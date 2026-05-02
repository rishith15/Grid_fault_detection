/**
 * topology.js — SVG Grid Topology Map Renderer
 * Renders a 5-node power grid with animated fault highlighting.
 */

const Topology = (() => {
  const NODES = [
    { id: 'sub',   label: 'Substation',   x: 50,  y: 50,  r: 14 },
    { id: 'bus1',  label: 'Bus A',        x: 22,  y: 78,  r: 10 },
    { id: 'bus2',  label: 'Bus B',        x: 50,  y: 82,  r: 10 },
    { id: 'bus3',  label: 'Bus C',        x: 78,  y: 78,  r: 10 },
    { id: 'load1', label: 'Load Zone 1',  x: 15,  y: 90,  r:  8 },
    { id: 'load2', label: 'Load Zone 2',  x: 42,  y: 92,  r:  8 },
    { id: 'load3', label: 'Load Zone 3',  x: 62,  y: 92,  r:  8 },
    { id: 'load4', label: 'Load Zone 4',  x: 84,  y: 90,  r:  8 },
  ];

  const EDGES = [
    ['sub',  'bus1'], ['sub',  'bus2'], ['sub',  'bus3'],
    ['bus1', 'load1'], ['bus2', 'load2'], ['bus2', 'load3'], ['bus3', 'load4'],
  ];

  // Fault → affected nodes mapping
  const FAULT_NODES = {
    'normal':       [],
    'voltage-sag':  ['bus1', 'load1'],
    'overcurrent':  ['bus2', 'load2', 'load3'],
    'earth-fault':  ['bus3', 'load4'],
    'harmonic':     ['sub', 'bus1', 'bus2', 'bus3'],
    'imbalance':    ['bus3', 'load3', 'load4'],
  };

  const NODE_COLORS = {
    normal:  { fill: 'rgba(0,40,80,0.8)', stroke: '#00d4ff' },
    fault:   { fill: 'rgba(80,10,10,0.8)', stroke: '#ff3355' },
    warn:    { fill: 'rgba(60,40,0,0.8)',  stroke: '#ffd600' },
  };

  let svgEl = null;
  let nodeEls = {};
  let edgeEls = {};
  let tooltipEl = null;

  function init(svgId) {
    svgEl = document.getElementById(svgId);
    if (!svgEl) return;
    svgEl.innerHTML = '';

    const NS = 'http://www.w3.org/2000/svg';
    const W = svgEl.getBoundingClientRect().width || 280;
    const H = svgEl.getBoundingClientRect().height || 200;
    svgEl.setAttribute('viewBox', '0 0 100 100');

    // Defs: glow filter
    const defs = document.createElementNS(NS, 'defs');
    defs.innerHTML = `
      <filter id="glow-red" x="-50%" y="-50%" width="200%" height="200%">
        <feGaussianBlur stdDeviation="1.5" result="blur"/>
        <feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge>
      </filter>
      <filter id="glow-blue" x="-50%" y="-50%" width="200%" height="200%">
        <feGaussianBlur stdDeviation="1" result="blur"/>
        <feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge>
      </filter>
    `;
    svgEl.appendChild(defs);

    // Draw edges
    EDGES.forEach(([a, b]) => {
      const na = NODES.find(n => n.id === a);
      const nb = NODES.find(n => n.id === b);
      const line = document.createElementNS(NS, 'line');
      line.setAttribute('x1', na.x); line.setAttribute('y1', na.y);
      line.setAttribute('x2', nb.x); line.setAttribute('y2', nb.y);
      line.setAttribute('class', 'topo-line');
      line.setAttribute('id', `edge-${a}-${b}`);
      svgEl.appendChild(line);
      edgeEls[`${a}-${b}`] = line;
    });

    // Draw nodes
    NODES.forEach(node => {
      const g = document.createElementNS(NS, 'g');
      g.setAttribute('class', 'topo-node');
      g.setAttribute('id', `node-${node.id}`);

      const circle = document.createElementNS(NS, 'circle');
      circle.setAttribute('cx', node.x);
      circle.setAttribute('cy', node.y);
      circle.setAttribute('r', node.r);
      circle.setAttribute('fill', NODE_COLORS.normal.fill);
      circle.setAttribute('stroke', NODE_COLORS.normal.stroke);
      circle.setAttribute('stroke-width', '1.5');
      circle.setAttribute('filter', 'url(#glow-blue)');

      const text = document.createElementNS(NS, 'text');
      text.setAttribute('x', node.x);
      text.setAttribute('y', node.y + node.r + 3.5);
      text.setAttribute('text-anchor', 'middle');
      text.setAttribute('font-size', '2.8');
      text.setAttribute('fill', '#7ba8cc');
      text.setAttribute('font-family', 'Inter,sans-serif');
      text.textContent = node.label;

      g.appendChild(circle);
      g.appendChild(text);

      // Icon in center
      const icon = document.createElementNS(NS, 'text');
      icon.setAttribute('x', node.x);
      icon.setAttribute('y', node.y + 1.2);
      icon.setAttribute('text-anchor', 'middle');
      icon.setAttribute('font-size', node.id === 'sub' ? '6' : '4.5');
      icon.setAttribute('fill', '#00d4ff');
      icon.setAttribute('font-family', 'sans-serif');
      icon.textContent = node.id === 'sub' ? '⚡' : node.id.startsWith('bus') ? '◈' : '⬡';
      g.appendChild(icon);

      svgEl.appendChild(g);
      nodeEls[node.id] = { g, circle, icon };
    });
  }

  function update(classKey) {
    if (!svgEl) return;
    const faulted = FAULT_NODES[classKey] || [];

    NODES.forEach(node => {
      const el = nodeEls[node.id];
      if (!el) return;
      const isFault = faulted.includes(node.id);
      if (isFault) {
        el.circle.setAttribute('fill', NODE_COLORS.fault.fill);
        el.circle.setAttribute('stroke', NODE_COLORS.fault.stroke);
        el.circle.setAttribute('filter', 'url(#glow-red)');
        el.g.setAttribute('class', 'topo-node fault');
      } else {
        el.circle.setAttribute('fill', NODE_COLORS.normal.fill);
        el.circle.setAttribute('stroke', NODE_COLORS.normal.stroke);
        el.circle.setAttribute('filter', 'url(#glow-blue)');
        el.g.setAttribute('class', 'topo-node');
      }
    });

    // Update edges
    EDGES.forEach(([a, b]) => {
      const line = edgeEls[`${a}-${b}`];
      if (!line) return;
      const isFault = faulted.includes(a) && faulted.includes(b);
      if (isFault) {
        line.setAttribute('class', 'topo-line fault-path');
        line.setAttribute('stroke-width', '2');
      } else {
        line.setAttribute('class', 'topo-line');
        line.setAttribute('stroke-width', '1.5');
      }
    });
  }

  return { init, update };
})();
