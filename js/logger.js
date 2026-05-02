/**
 * logger.js — Fault Event Logger with CSV Export
 */

const Logger = (() => {
  const MAX_ENTRIES = 200;
  let entries = [];

  const FAULT_COLORS = {
    'normal':       '#00ff88',
    'voltage-sag':  '#ffd600',
    'overcurrent':  '#ff3355',
    'earth-fault':  '#ff6b2b',
    'harmonic':     '#4d9fff',
    'imbalance':    '#b44dff',
  };

  const FAULT_ICONS = {
    'normal':       '✓',
    'voltage-sag':  '⚡',
    'overcurrent':  '🔺',
    'earth-fault':  '⚠',
    'harmonic':     '〜',
    'imbalance':    '⊿',
  };

  function log(classKey, className, confidence, latencyMs) {
    const now = new Date();
    const entry = {
      ts: now.toISOString(),
      timeStr: now.toLocaleTimeString('en-GB', { hour12: false }),
      classKey,
      className,
      confidence: (confidence * 100).toFixed(1),
      latencyMs: latencyMs.toFixed(2),
    };
    entries.unshift(entry);
    if (entries.length > MAX_ENTRIES) entries.pop();
    return entry;
  }

  function getRecent(n = 20) { return entries.slice(0, n); }
  function getAll() { return [...entries]; }
  function getColor(key) { return FAULT_COLORS[key] || '#aaa'; }
  function getIcon(key) { return FAULT_ICONS[key] || '?'; }

  function exportCSV() {
    const header = 'Timestamp,Fault Type,Class Key,Confidence (%),Latency (ms)';
    const rows = entries.map(e =>
      `${e.ts},${e.className},${e.classKey},${e.confidence},${e.latencyMs}`
    );
    const csv = [header, ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `fault-log-${new Date().toISOString().slice(0,19).replace(/:/g,'-')}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function getFaultCounts() {
    const counts = {};
    entries.forEach(e => { counts[e.classKey] = (counts[e.classKey] || 0) + 1; });
    return counts;
  }

  return { log, getRecent, getAll, exportCSV, getColor, getIcon, getFaultCounts };
})();
