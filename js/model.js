/**
 * model.js — TensorFlow.js MLP for Smart Grid Fault Classification
 * Architecture: 12 → 64 → 32 → 16 → 6
 * Trains entirely in-browser on synthetic data. No cloud, no file I/O.
 */

const GridModel = (() => {
  const CLASSES = [
    'Normal', 'Voltage Sag', 'Overcurrent',
    'Earth Fault', 'Harmonic Distortion', 'Phase Imbalance'
  ];
  const CLASS_KEYS = ['normal', 'voltage-sag', 'overcurrent', 'earth-fault', 'harmonic', 'imbalance'];

  let model = null;
  let modelSizeMB = 0;

  // ── Synthetic training data generator ───────────────────
  function generateSample(classIdx) {
    const f = new Float32Array(12);
    const rn = (mu, sig) => mu + sig * (Math.random() * 2 - 1);
    const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

    switch (classIdx) {
      case 0: // Normal
        f[0] = rn(1.0, 0.03); f[1] = rn(1.0, 0.03); f[2] = rn(1.0, 0.03);
        f[3] = rn(1.0, 0.05); f[4] = rn(1.0, 0.05); f[5] = rn(1.0, 0.05);
        f[6] = rn(0.03, 0.01); f[7] = rn(0.02, 0.01);
        f[8] = rn(0.01, 0.005); f[9] = rn(0.01, 0.005);
        f[10] = rn(0.97, 0.01); f[11] = rn(0.02, 0.01);
        break;
      case 1: // Voltage Sag
        f[0] = rn(0.55, 0.06); f[1] = rn(0.65, 0.06); f[2] = rn(0.98, 0.03);
        f[3] = rn(0.95, 0.08); f[4] = rn(0.95, 0.08); f[5] = rn(1.0, 0.05);
        f[6] = rn(0.05, 0.02); f[7] = rn(0.03, 0.01);
        f[8] = rn(0.15, 0.04); f[9] = rn(0.05, 0.02);
        f[10] = rn(0.88, 0.04); f[11] = rn(0.05, 0.02);
        break;
      case 2: // Overcurrent
        f[0] = rn(0.95, 0.04); f[1] = rn(0.92, 0.04); f[2] = rn(0.90, 0.04);
        f[3] = rn(2.8, 0.25);  f[4] = rn(2.4, 0.20);  f[5] = rn(2.1, 0.18);
        f[6] = rn(0.08, 0.03); f[7] = rn(0.04, 0.02);
        f[8] = rn(0.03, 0.01); f[9] = rn(0.12, 0.04);
        f[10] = rn(0.75, 0.06); f[11] = rn(0.15, 0.05);
        break;
      case 3: // Earth Fault
        f[0] = rn(0.90, 0.06); f[1] = rn(0.98, 0.03); f[2] = rn(0.97, 0.03);
        f[3] = rn(1.4, 0.15);  f[4] = rn(0.95, 0.06); f[5] = rn(0.92, 0.06);
        f[6] = rn(0.12, 0.04); f[7] = rn(0.03, 0.01);
        f[8] = rn(0.08, 0.03); f[9] = rn(0.10, 0.04);
        f[10] = rn(0.80, 0.06); f[11] = rn(0.55, 0.10);
        break;
      case 4: // Harmonic Distortion
        f[0] = rn(1.05, 0.05); f[1] = rn(1.04, 0.05); f[2] = rn(1.05, 0.05);
        f[3] = rn(1.1, 0.08);  f[4] = rn(1.1, 0.08);  f[5] = rn(1.1, 0.08);
        f[6] = rn(0.38, 0.06); f[7] = rn(0.04, 0.02);
        f[8] = rn(0.02, 0.01); f[9] = rn(0.08, 0.03);
        f[10] = rn(0.65, 0.07); f[11] = rn(0.08, 0.03);
        break;
      case 5: // Phase Imbalance
        f[0] = rn(1.0, 0.03);  f[1] = rn(1.0, 0.03);  f[2] = rn(0.60, 0.06);
        f[3] = rn(1.0, 0.05);  f[4] = rn(1.0, 0.05);  f[5] = rn(0.55, 0.07);
        f[6] = rn(0.06, 0.02); f[7] = rn(0.08, 0.03);
        f[8] = rn(0.22, 0.05); f[9] = rn(0.25, 0.05);
        f[10] = rn(0.85, 0.05); f[11] = rn(0.12, 0.04);
        break;
    }
    // clamp all to reasonable range
    for (let i = 0; i < 12; i++) f[i] = clamp(f[i], -0.1, 4.0);
    return f;
  }

  function generateDataset(samplesPerClass = 250) {
    const xs = [], ys = [];
    for (let c = 0; c < 6; c++) {
      for (let i = 0; i < samplesPerClass; i++) {
        xs.push(generateSample(c));
        ys.push(c);
      }
    }
    // Shuffle
    for (let i = xs.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [xs[i], xs[j]] = [xs[j], xs[i]];
      [ys[i], ys[j]] = [ys[j], ys[i]];
    }
    return { xs, ys };
  }

  // ── Model definition ─────────────────────────────────────
  function buildModel() {
    const m = tf.sequential();
    m.add(tf.layers.dense({ inputShape: [12], units: 64, activation: 'relu',
      kernelInitializer: 'heNormal' }));
    m.add(tf.layers.batchNormalization());
    m.add(tf.layers.dropout({ rate: 0.2 }));
    m.add(tf.layers.dense({ units: 32, activation: 'relu', kernelInitializer: 'heNormal' }));
    m.add(tf.layers.batchNormalization());
    m.add(tf.layers.dropout({ rate: 0.15 }));
    m.add(tf.layers.dense({ units: 16, activation: 'relu', kernelInitializer: 'heNormal' }));
    m.add(tf.layers.dense({ units: 6, activation: 'softmax' }));
    m.compile({
      optimizer: tf.train.adam(0.002),
      loss: 'sparseCategoricalCrossentropy',
      metrics: ['accuracy'],
    });
    return m;
  }

  // ── Compute model size from weights ──────────────────────
  function computeModelSizeMB(m) {
    let totalParams = 0;
    m.getWeights().forEach(w => { totalParams += w.size; });
    return ((totalParams * 4) / (1024 * 1024)).toFixed(4); // float32 = 4 bytes
  }

  // ── Train ────────────────────────────────────────────────
  async function train(onProgress) {
    onProgress({ pct: 5 });
    await tf.nextFrame();

    const { xs, ys } = generateDataset(120);
    const xT = tf.tensor2d(xs.map(a => Array.from(a)));
    const yT = tf.tensor1d(ys, 'float32'); // TF.js floor() in sparseCCE requires float32

    onProgress({ pct: 15 });
    await tf.nextFrame();

    model = buildModel();

    onProgress({ pct: 20 });
    await tf.nextFrame();

    const EPOCHS = 8;
    await model.fit(xT, yT, {
      epochs: EPOCHS,
      batchSize: 32,
      validationSplit: 0.15,
      shuffle: true,
      callbacks: {
        onEpochEnd: async (epoch, logs) => {
          const pct = 20 + Math.round((epoch / EPOCHS) * 70);
          onProgress({ pct });   // silent — no text shown
          await tf.nextFrame();
        },
      },
    });

    xT.dispose();
    yT.dispose();

    modelSizeMB = computeModelSizeMB(model);
    onProgress({ phase: 'Model ready ✓', pct: 100, sizeMB: modelSizeMB });

    return { sizeMB: modelSizeMB };
  }

  // ── Inference ─────────────────────────────────────────────
  function predict(features) {
    if (!model) return null;

    const t0 = performance.now();
    const inputTensor = tf.tensor2d([Array.from(features)]);
    const probsTensor = model.predict(inputTensor);
    const probs = probsTensor.dataSync();
    const latency = performance.now() - t0;

    inputTensor.dispose();
    probsTensor.dispose();

    const classIdx = probs.indexOf(Math.max(...probs));
    return {
      classIdx,
      className: CLASSES[classIdx],
      classKey: CLASS_KEYS[classIdx],
      probs: Array.from(probs),
      latency,
    };
  }

  function getClasses() { return CLASSES; }
  function getClassKeys() { return CLASS_KEYS; }
  function getSizeMB() { return modelSizeMB; }
  function isReady() { return model !== null; }

  return { train, predict, getClasses, getClassKeys, getSizeMB, isReady };
})();
