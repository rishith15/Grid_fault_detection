/**
 * charts.js — Real-time Chart Renderers
 * Uses HTML5 Canvas for waveform (no library needed for performance)
 * and Chart.js for latency sparkline.
 */

const Charts = (() => {
  // ── Waveform renderer (Canvas) ───────────────────────────
  let waveCanvas, waveCtx;
  let waveBuffer = { l1: [], l2: [], l3: [] };

  function initWaveform(canvasId) {
    waveCanvas = document.getElementById(canvasId);
    waveCtx = waveCanvas.getContext('2d');
    const dpr = window.devicePixelRatio || 1;
    const rect = waveCanvas.getBoundingClientRect();
    const w = rect.width  || waveCanvas.offsetWidth  || 600;
    const h = rect.height || waveCanvas.offsetHeight || 180;
    waveCanvas.width  = w * dpr;
    waveCanvas.height = h * dpr;
    waveCtx.scale(dpr, dpr);
  }

  function updateWaveform(wavePoints) {
    if (!waveCtx) return;
    waveBuffer = wavePoints;
    drawWaveform();
  }

  function drawWaveform() {
    const w = waveCanvas.getBoundingClientRect().width;
    const h = waveCanvas.getBoundingClientRect().height;
    const ctx = waveCtx;

    ctx.clearRect(0, 0, w, h);

    // Background
    ctx.fillStyle = 'rgba(5,15,30,0.6)';
    ctx.fillRect(0, 0, w, h);

    // Grid lines
    ctx.strokeStyle = 'rgba(0,212,255,0.06)';
    ctx.lineWidth = 1;
    for (let i = 0; i <= 4; i++) {
      const y = (h / 4) * i;
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
    }
    // Zero line
    ctx.strokeStyle = 'rgba(0,212,255,0.15)';
    ctx.beginPath(); ctx.moveTo(0, h/2); ctx.lineTo(w, h/2); ctx.stroke();

    // Draw each phase
    const phases = [
      { key: 'l1', color: '#ff6384', glow: 'rgba(255,99,132,0.3)' },
      { key: 'l2', color: '#36a2eb', glow: 'rgba(54,162,235,0.3)' },
      { key: 'l3', color: '#ffce56', glow: 'rgba(255,206,86,0.3)' },
    ];

    phases.forEach(({ key, color, glow }) => {
      const data = waveBuffer[key];
      if (!data || data.length < 2) return;
      const maxV = 400; // peak voltage range for display
      const step = w / (data.length - 1);

      ctx.shadowColor = glow;
      ctx.shadowBlur = 6;
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      data.forEach((v, i) => {
        const x = i * step;
        const y = h / 2 - (v / maxV) * (h / 2 - 8);
        i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
      });
      ctx.stroke();
      ctx.shadowBlur = 0;
    });
  }

  // ── Latency Sparkline (Canvas) ───────────────────────────
  let sparkCanvas, sparkCtx;

  function initSparkline(canvasId) {
    sparkCanvas = document.getElementById(canvasId);
    sparkCtx = sparkCanvas.getContext('2d');
    const dpr = window.devicePixelRatio || 1;
    const rect = sparkCanvas.getBoundingClientRect();
    const w = rect.width  || sparkCanvas.offsetWidth  || 280;
    const h = rect.height || sparkCanvas.offsetHeight || 70;
    sparkCanvas.width  = w * dpr;
    sparkCanvas.height = h * dpr;
    sparkCtx.scale(dpr, dpr);
  }

  function updateSparkline(history) {
    if (!sparkCtx || history.length < 2) return;
    const ctx = sparkCtx;
    const w = sparkCanvas.getBoundingClientRect().width;
    const h = sparkCanvas.getBoundingClientRect().height;

    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(5,15,30,0.4)';
    ctx.fillRect(0, 0, w, h);

    // 100ms target line
    const maxVal = Math.max(150, ...history);
    const targetY = h - (100 / maxVal) * (h - 8);
    ctx.setLineDash([4, 4]);
    ctx.strokeStyle = 'rgba(255,214,0,0.4)';
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(0, targetY); ctx.lineTo(w, targetY); ctx.stroke();
    ctx.setLineDash([]);

    // Fill gradient
    const step = w / (history.length - 1);
    ctx.beginPath();
    history.forEach((v, i) => {
      const x = i * step;
      const y = h - (v / maxVal) * (h - 8);
      i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
    });
    ctx.lineTo(w, h); ctx.lineTo(0, h); ctx.closePath();
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, 'rgba(0,212,255,0.3)');
    grad.addColorStop(1, 'rgba(0,212,255,0.02)');
    ctx.fillStyle = grad;
    ctx.fill();

    // Line
    ctx.beginPath();
    history.forEach((v, i) => {
      const x = i * step;
      const y = h - (v / maxVal) * (h - 8);
      i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
    });
    ctx.strokeStyle = '#00d4ff';
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  // ── Heatmap (Canvas) ─────────────────────────────────────
  let heatCanvas, heatCtx;
  let heatData = [];   // array of { classKey, ts }
  const HEAT_COLS = 60;

  function initHeatmap(canvasId) {
    heatCanvas = document.getElementById(canvasId);
    heatCtx = heatCanvas.getContext('2d');
  }

  const HEAT_COLORS = {
    'normal':       [0, 255, 136],
    'voltage-sag':  [255, 214, 0],
    'overcurrent':  [255, 51, 85],
    'earth-fault':  [255, 107, 43],
    'harmonic':     [77, 159, 255],
    'imbalance':    [180, 77, 255],
  };

  function updateHeatmap(classKey) {
    heatData.push(classKey);
    if (heatData.length > HEAT_COLS) heatData.shift();
    if (!heatCtx) return;

    const w = heatCanvas.width;
    const h = heatCanvas.height;
    const cw = w / HEAT_COLS;

    heatCtx.clearRect(0, 0, w, h);
    heatData.forEach((key, i) => {
      const col = HEAT_COLORS[key] || [80, 80, 80];
      const alpha = 0.4 + (i / heatData.length) * 0.6;
      heatCtx.fillStyle = `rgba(${col[0]},${col[1]},${col[2]},${alpha})`;
      heatCtx.fillRect(i * cw, 0, cw - 1, h);
    });
  }

  // ── PES Ring ─────────────────────────────────────────────
  function updatePesRing(pesValue) {
    const circle = document.getElementById('pes-ring-circle');
    if (!circle) return;
    const r = 54;
    const circumference = 2 * Math.PI * r;
    const offset = circumference - (pesValue / 100) * circumference;
    circle.setAttribute('stroke-dasharray', circumference);
    circle.setAttribute('stroke-dashoffset', offset);
    const hue = (pesValue / 100) * 120; // red(0) → green(120)
    circle.setAttribute('stroke', `hsl(${hue},100%,55%)`);
  }

  return {
    initWaveform, updateWaveform,
    initSparkline, updateSparkline,
    initHeatmap, updateHeatmap,
    updatePesRing,
  };
})();
