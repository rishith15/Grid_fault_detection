/**
 * app.js — Main orchestration bootstrap
 * Wires together simulator, model, metrics, charts, topology, logger, and UI.
 */

// ── DOM helpers ──────────────────────────────────────────────
const $ = id => document.getElementById(id);
const setTxt = (id, val) => { const el = $(id); if (el) el.textContent = val; };
const setStyle = (id, prop, val) => { const el = $(id); if (el) el.style[prop] = val; };

// ── State ────────────────────────────────────────────────────
let lastClassKey = 'normal';
let animFrame = null;
let inferenceInterval = null;
const INFERENCE_INTERVAL_MS = 500;

// ── Loading overlay ──────────────────────────────────────────
function setLoading(pct, statusText) {
  setStyle('loading-bar', 'width', pct + '%');
  setTxt('loading-status', statusText);
}

function hideLoading() {
  const overlay = $('loading-overlay');
  overlay.style.transition = 'opacity 0.6s ease';
  overlay.style.opacity = '0';
  setTimeout(() => overlay.style.display = 'none', 650);
}

// ── UI Update: Fault badge ────────────────────────────────────
function updateFaultBadge(classKey, className, confidence) {
  const badge = $('fault-badge');
  if (!badge) return;
  badge.className = `fault-badge ${classKey}`;
  badge.innerHTML = `<span>${getFaultIcon(classKey)}</span><span>${className}</span>`;
  $('fault-badge').classList.add('fault-active');
  setTimeout(() => $('fault-badge')?.classList.remove('fault-active'), 1200);
}

function getFaultIcon(key) {
  const icons = {
    'normal':'✓','voltage-sag':'⚡','overcurrent':'🔺',
    'earth-fault':'⚠','harmonic':'〜','imbalance':'⊿'
  };
  return icons[key] || '?';
}

// ── Confidence bars ───────────────────────────────────────────
const CONF_COLORS = {
  'normal':'#00ff88','voltage-sag':'#ffd600','overcurrent':'#ff3355',
  'earth-fault':'#ff6b2b','harmonic':'#4d9fff','imbalance':'#b44dff'
};
const CLASS_KEYS = ['normal','voltage-sag','overcurrent','earth-fault','harmonic','imbalance'];

function updateConfidenceBars(probs) {
  CLASS_KEYS.forEach((key, i) => {
    const fill = $(`conf-fill-${i}`);
    const pct = $(`conf-pct-${i}`);
    const val = (probs[i] * 100).toFixed(1);
    if (fill) { fill.style.width = val + '%'; fill.style.background = CONF_COLORS[key]; }
    if (pct) pct.textContent = val + '%';
  });
}

// ── Phase display bars ────────────────────────────────────────
function updatePhaseDisplay(display) {
  const VNOM = 325; // peak
  const INOM = 141;
  ['1','2','3'].forEach((n, i) => {
    const vPct = Math.min((display[`v${n}`] / VNOM) * 100, 130);
    const iPct = Math.min((display[`i${n}`] / INOM) * 100, 130);
    const phKey = `l${n}`;
    const vFill = document.querySelector(`.phase-fill.${phKey}`);
    if (vFill) vFill.style.width = Math.min(vPct, 100) + '%';
    const vVal = document.querySelector(`.phase-val[data-ph="${phKey}"]`);
    if (vVal) vVal.textContent = display[`v${n}`].toFixed(1) + ' V';
  });
  setTxt('disp-freq', display.freq + ' Hz');
  setTxt('disp-thd',  display.thd  + ' %');
  setTxt('disp-vimb', display.vImb + ' %');
  setTxt('disp-pf',   display.pf);
  setTxt('disp-ni',   display.neutralI + ' A');
}

// ── Metrics display ───────────────────────────────────────────
function updateMetricsDisplay(sum) {
  setTxt('met-avg-lat',  sum.avg + ' ms');
  setTxt('met-p95-lat',  sum.p95 + ' ms');
  setTxt('met-throughput', sum.throughput + ' inf/s');
  setTxt('met-model-size', sum.modelMB + ' MB');
  setTxt('met-count',    sum.count);

  const latEl = $('met-avg-lat');
  if (latEl) { latEl.className = 'metric-val ' + sum.status; }

  $('pes-number').textContent = sum.pes;
  Charts.updatePesRing(parseFloat(sum.pes));
  Charts.updateSparkline(Metrics.getHistory());
}

// ── Fault log render ──────────────────────────────────────────
function renderFaultLog() {
  const logEl = $('fault-log');
  if (!logEl) return;
  const entries = Logger.getRecent(20);
  logEl.innerHTML = entries.map(e => `
    <div class="log-entry">
      <span class="log-time">${e.timeStr}</span>
      <span class="log-dot" style="background:${Logger.getColor(e.classKey)}"></span>
      <span class="log-text">${Logger.getIcon(e.classKey)} ${e.className}</span>
      <span class="log-conf">${e.confidence}% · ${e.latencyMs}ms</span>
    </div>
  `).join('');
}

// ── System status header ──────────────────────────────────────
function updateHeaderStatus(classKey) {
  const dot = $('status-dot-main');
  if (!dot) return;
  if (classKey === 'normal') {
    dot.className = 'status-dot';
    setTxt('status-text-main', 'Grid Normal');
  } else if (classKey === 'overcurrent' || classKey === 'earth-fault') {
    dot.className = 'status-dot critical';
    setTxt('status-text-main', 'CRITICAL FAULT');
  } else {
    dot.className = 'status-dot warning';
    setTxt('status-text-main', 'Fault Detected');
  }
}

// ── Clock ─────────────────────────────────────────────────────
function startClock() {
  const el = $('header-clock');
  if (!el) return;
  function tick() {
    el.textContent = new Date().toLocaleTimeString('en-GB', { hour12: false });
  }
  tick();
  setInterval(tick, 1000);
}

// ── Waveform render loop ──────────────────────────────────────
let lastWavePoints = { l1: [], l2: [], l3: [] };
function waveLoop() {
  const { wavePoints } = Simulator.tick(0.02);
  lastWavePoints = wavePoints;
  Charts.updateWaveform(wavePoints);
  animFrame = requestAnimationFrame(waveLoop);
}

// ── Inference loop ────────────────────────────────────────────
function runInference() {
  const { features, display, faultMode } = Simulator.tick(0);
  if (!GridModel.isReady()) return;

  const result = GridModel.predict(features);
  if (!result) return;

  Metrics.record(result.latency);
  const entry = Logger.log(result.classKey, result.className, result.probs[result.classIdx], result.latency);

  updateFaultBadge(result.classKey, result.className, result.probs[result.classIdx]);
  updateConfidenceBars(result.probs);
  updatePhaseDisplay(display);
  updateMetricsDisplay(Metrics.summary());
  Topology.update(result.classKey);
  Charts.updateHeatmap(result.classKey);
  renderFaultLog();
  updateHeaderStatus(result.classKey);

  lastClassKey = result.classKey;
}

// ── Controls ──────────────────────────────────────────────────
function initControls() {
  const autoToggle = $('ctrl-auto-fault');
  if (autoToggle) {
    autoToggle.addEventListener('change', e => Simulator.setAutoFault(e.target.checked));
  }

  const probSlider = $('ctrl-fault-prob');
  const probLabel  = $('ctrl-fault-prob-val');
  if (probSlider) {
    probSlider.addEventListener('input', e => {
      const val = parseFloat(e.target.value);
      Simulator.setFaultProb(val / 100);
      if (probLabel) probLabel.textContent = val + '%';
    });
  }

  const forceSelect = $('ctrl-force-fault');
  const forceBtn    = $('ctrl-force-btn');
  if (forceBtn && forceSelect) {
    forceBtn.addEventListener('click', () => {
      const type = forceSelect.value;
      if (type !== 'none') Simulator.forceFault(type);
    });
  }

  const exportBtn = $('ctrl-export-btn');
  if (exportBtn) exportBtn.addEventListener('click', () => Logger.exportCSV());
}

// ── Bootstrap ─────────────────────────────────────────────
async function bootstrap() {
  try {
    startClock();

    const sub = document.getElementById('loading-sub');
    if (sub) sub.textContent = 'Initializing edge AI runtime…';
    setLoading(5, 'Setting up TensorFlow.js WebGL backend…');
    await new Promise(r => setTimeout(r, 200));

    // Warm up TF backend
    await tf.ready();
    setLoading(12, 'TF.js backend ready → ' + tf.getBackend());
    await new Promise(r => setTimeout(r, 200));

    // Train model
    await GridModel.train(({ phase, pct, sizeMB }) => {
      setLoading(pct, phase);
      if (sizeMB) {
        Metrics.setModelSize(sizeMB);
        setTxt('model-size-display', sizeMB + ' MB');
      }
    });

    setLoading(100, 'Launching dashboard…');
    await new Promise(r => setTimeout(r, 300));
    hideLoading();

    // Give the browser one frame to paint the dashboard before measuring canvas
    await new Promise(r => requestAnimationFrame(() => setTimeout(r, 50)));

    Charts.initWaveform('waveform-canvas');
    Charts.initSparkline('latency-spark');
    Charts.initHeatmap('heatmap-canvas');
    Topology.init('topology-svg');
    initControls();

    // Start loops
    waveLoop();
    inferenceInterval = setInterval(runInference, INFERENCE_INTERVAL_MS);

    // Display model info
    setTxt('model-arch-display', '12→64→32→16→6');
    setTxt('model-size-display', GridModel.getSizeMB() + ' MB');

  } catch (err) {
    console.error('Bootstrap error:', err);
    setTxt('loading-status', 'ERROR: ' + (err.message || err));
    const bar = document.getElementById('loading-bar');
    if (bar) { bar.style.width = '100%'; bar.style.background = '#ff3355'; }
  }
}

// Wait until both DOM and TF.js are ready before bootstrapping
function startWhenReady() {
  if (typeof tf !== 'undefined') {
    bootstrap();
  } else {
    // TF.js script hasn't loaded yet — wait for its onload callback
    window._tfReadyCb = bootstrap;
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', startWhenReady);
} else {
  startWhenReady();
}
