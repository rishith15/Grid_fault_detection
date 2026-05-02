/**
 * simulator.js — 3-Phase Smart Grid Signal Generator
 * Generates realistic voltage/current waveforms and injects fault signatures.
 */

const Simulator = (() => {
  // Config
  const NOMINAL_V = 230;   // Vrms per phase
  const NOMINAL_F = 50;    // Hz
  const NOMINAL_I = 100;   // A per phase

  let t = 0;               // simulation time in seconds
  let faultMode = 'none';  // current fault being injected
  let faultProb = 0.05;    // probability of random fault injection
  let autoFault = true;    // auto-inject faults
  let faultTimer = 0;      // countdown for current fault duration

  const FAULT_DURATION = 4; // seconds per fault episode

  // Feature extraction history (for THD calculation)
  const waveHistory = { l1: [], l2: [], l3: [] };
  const HIST_LEN = 100;

  function setAutoFault(val) { autoFault = val; }
  function setFaultProb(val) { faultProb = val; }
  function forceFault(type) { faultMode = type; faultTimer = FAULT_DURATION; }

  /**
   * Gaussian noise
   */
  function randn(mu = 0, sigma = 1) {
    let u = 0, v = 0;
    while (u === 0) u = Math.random();
    while (v === 0) v = Math.random();
    return mu + sigma * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  }

  /**
   * THD approximation from last N samples
   */
  function computeTHD(samples) {
    if (samples.length < 10) return 0.03;
    const fundamental = Math.max(...samples.map(Math.abs)) || 1;
    const noise = samples.reduce((s, v) => s + v * v, 0) / samples.length;
    const rms = Math.sqrt(noise);
    return Math.min(Math.abs((rms / fundamental) - 0.707), 0.5);
  }

  /**
   * Main tick — returns { features, wavePoints, meta }
   * features: 12-element Float32Array fed to the model
   * wavePoints: { l1, l2, l3 } — recent amplitude samples for chart
   */
  function tick(dt = 0.05) {
    t += dt;

    // Auto-fault management
    if (autoFault) {
      if (faultTimer > 0) {
        faultTimer -= dt;
        if (faultTimer <= 0) {
          faultMode = 'none';
          faultTimer = 0;
        }
      } else {
        if (Math.random() < faultProb * dt) {
          const faults = ['voltage-sag', 'overcurrent', 'earth-fault', 'harmonic', 'imbalance'];
          faultMode = faults[Math.floor(Math.random() * faults.length)];
          faultTimer = FAULT_DURATION;
        }
      }
    }

    const w = 2 * Math.PI * NOMINAL_F;
    const noise = () => randn(0, 1.5);

    // Phase offsets
    const ph1 = 0, ph2 = -2 * Math.PI / 3, ph3 = 2 * Math.PI / 3;

    // Base waveform
    let v1 = NOMINAL_V * Math.sqrt(2) * Math.sin(w * t + ph1) + noise();
    let v2 = NOMINAL_V * Math.sqrt(2) * Math.sin(w * t + ph2) + noise();
    let v3 = NOMINAL_V * Math.sqrt(2) * Math.sin(w * t + ph3) + noise();
    let i1 = NOMINAL_I * Math.sqrt(2) * Math.sin(w * t + ph1 - 0.2) + noise();
    let i2 = NOMINAL_I * Math.sqrt(2) * Math.sin(w * t + ph2 - 0.2) + noise();
    let i3 = NOMINAL_I * Math.sqrt(2) * Math.sin(w * t + ph3 - 0.2) + noise();
    let freq = NOMINAL_F + randn(0, 0.05);
    let harmExtra = 0;

    // Fault injection
    switch (faultMode) {
      case 'voltage-sag':
        v1 *= 0.55 + randn(0, 0.04);  // 45% sag on L1
        v2 *= 0.65 + randn(0, 0.03);
        break;
      case 'overcurrent':
        i1 *= 2.8 + randn(0, 0.2);
        i2 *= 2.4 + randn(0, 0.15);
        i3 *= 2.1 + randn(0, 0.1);
        break;
      case 'earth-fault':
        // Neutral current spike + zero-sequence disturbance
        v1 += 80 * Math.sin(3 * w * t) + noise() * 5;
        i1 += 60 * Math.sin(3 * w * t + 0.5);
        break;
      case 'harmonic':
        harmExtra = 0.35 * NOMINAL_V * Math.sqrt(2) * Math.sin(5 * w * t + ph1)
                  + 0.20 * NOMINAL_V * Math.sqrt(2) * Math.sin(7 * w * t + ph1);
        v1 += harmExtra;
        v2 += harmExtra * 0.8;
        v3 += harmExtra * 0.9;
        break;
      case 'imbalance':
        v3 *= 0.60 + randn(0, 0.05);
        i3 *= 0.55 + randn(0, 0.05);
        freq += randn(0, 0.3);
        break;
    }

    // Update history
    const push = (arr, val) => { arr.push(val); if (arr.length > HIST_LEN) arr.shift(); };
    push(waveHistory.l1, v1);
    push(waveHistory.l2, v2);
    push(waveHistory.l3, v3);

    // ─── Feature extraction (12 features) ───
    const rms1 = Math.sqrt(waveHistory.l1.reduce((s,x)=>s+x*x,0)/waveHistory.l1.length || 1);
    const rms2 = Math.sqrt(waveHistory.l2.reduce((s,x)=>s+x*x,0)/waveHistory.l2.length || 1);
    const rms3 = Math.sqrt(waveHistory.l3.reduce((s,x)=>s+x*x,0)/waveHistory.l3.length || 1);
    const irms1 = Math.abs(i1) / Math.sqrt(2);
    const irms2 = Math.abs(i2) / Math.sqrt(2);
    const irms3 = Math.abs(i3) / Math.sqrt(2);

    const vAvg = (rms1 + rms2 + rms3) / 3 || 1;
    const vImb = Math.max(Math.abs(rms1-vAvg), Math.abs(rms2-vAvg), Math.abs(rms3-vAvg)) / vAvg;

    const iAvg = (irms1 + irms2 + irms3) / 3 || 1;
    const iImb = Math.max(Math.abs(irms1-iAvg), Math.abs(irms2-iAvg), Math.abs(irms3-iAvg)) / iAvg;

    const thd1 = computeTHD(waveHistory.l1);
    const freqDev = Math.abs(freq - NOMINAL_F) / NOMINAL_F;
    const neutralI = Math.abs(i1 + i2 + i3) / 3;
    const pf = Math.cos(0.2 + (faultMode === 'harmonic' ? 0.4 : 0));

    // Normalised features
    const features = new Float32Array([
      rms1 / (NOMINAL_V * Math.sqrt(2)),   // 0  V_rms_L1 norm
      rms2 / (NOMINAL_V * Math.sqrt(2)),   // 1  V_rms_L2 norm
      rms3 / (NOMINAL_V * Math.sqrt(2)),   // 2  V_rms_L3 norm
      irms1 / NOMINAL_I,                   // 3  I_rms_L1 norm
      irms2 / NOMINAL_I,                   // 4  I_rms_L2 norm
      irms3 / NOMINAL_I,                   // 5  I_rms_L3 norm
      Math.min(thd1, 1),                   // 6  THD
      freqDev * 20,                        // 7  freq deviation (scaled)
      Math.min(vImb, 1),                   // 8  voltage imbalance
      Math.min(iImb, 1),                   // 9  current imbalance
      pf,                                  // 10 power factor
      Math.min(neutralI / NOMINAL_I, 2),   // 11 neutral current norm
    ]);

    // Phase display values (per-unit of nominal)
    const display = {
      v1: rms1, v2: rms2, v3: rms3,
      i1: irms1, i2: irms2, i3: irms3,
      freq: freq.toFixed(3),
      thd: (thd1 * 100).toFixed(1),
      vImb: (vImb * 100).toFixed(1),
      iImb: (iImb * 100).toFixed(1),
      pf: pf.toFixed(3),
      neutralI: neutralI.toFixed(1),
    };

    // Recent wave samples (for chart — last 60 ticks)
    const wavePoints = {
      l1: [...waveHistory.l1].slice(-60),
      l2: [...waveHistory.l2].slice(-60),
      l3: [...waveHistory.l3].slice(-60),
    };

    return { features, display, wavePoints, faultMode };
  }

  function getCurrentFaultMode() { return faultMode; }

  return { tick, setAutoFault, setFaultProb, forceFault, getCurrentFaultMode };
})();
