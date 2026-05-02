/**
 * metrics.js — Edge Performance Metrics Engine
 * Tracks latency, model size, throughput, and Power Efficiency Score.
 */

const Metrics = (() => {
  const LATENCY_TARGET_MS = 100;
  const MAX_HISTORY = 120;

  let latencyHistory = [];
  let inferenceCount = 0;
  let startTime = performance.now();
  let modelSizeMB = 0;

  function setModelSize(mb) { modelSizeMB = parseFloat(mb); }

  function record(latencyMs) {
    latencyHistory.push(latencyMs);
    if (latencyHistory.length > MAX_HISTORY) latencyHistory.shift();
    inferenceCount++;
  }

  function avgLatency() {
    if (!latencyHistory.length) return 0;
    return latencyHistory.reduce((a, b) => a + b, 0) / latencyHistory.length;
  }

  function p95Latency() {
    if (!latencyHistory.length) return 0;
    const sorted = [...latencyHistory].sort((a, b) => a - b);
    return sorted[Math.floor(sorted.length * 0.95)] || 0;
  }

  function throughput() {
    const elapsed = (performance.now() - startTime) / 1000;
    return elapsed > 0 ? (inferenceCount / elapsed).toFixed(1) : 0;
  }

  /**
   * Power Efficiency Score (0–100)
   * Higher score = faster, smaller, more accurate inference on-device.
   * Formula: PES = clamp( (1/latency_ms) * (1/size_MB) * 1500, 0, 100 )
   * A model at 5ms latency, 0.2MB → PES = (1/5)*(1/0.2)*1500 = 1500 → 100 (clamped)
   * A model at 80ms, 45MB → PES = (1/80)*(1/45)*1500 = 0.42
   */
  function powerEfficiencyScore() {
    const lat = avgLatency() || 1;
    const sz = modelSizeMB || 0.1;
    const raw = (1 / lat) * (1 / sz) * 2000;
    return Math.min(100, Math.max(0, raw)).toFixed(1);
  }

  function latencyStatus(ms) {
    if (ms < 50)  return 'good';
    if (ms < 100) return 'warn';
    return 'crit';
  }

  function getHistory() { return [...latencyHistory]; }
  function getCount()   { return inferenceCount; }

  function summary() {
    const avg = avgLatency();
    return {
      avg: avg.toFixed(2),
      p95: p95Latency().toFixed(2),
      throughput: throughput(),
      pes: powerEfficiencyScore(),
      modelMB: modelSizeMB.toFixed(4),
      count: inferenceCount,
      status: latencyStatus(avg),
      underTarget: avg < LATENCY_TARGET_MS,
    };
  }

  return { record, setModelSize, summary, getHistory, getCount, latencyStatus };
})();
