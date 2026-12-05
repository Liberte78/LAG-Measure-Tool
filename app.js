window.onerror = (m, u, l) => {
  const e = document.getElementById('err');
  if (e) { e.style.display = 'block'; e.textContent = 'JS Error (line ' + l + '): ' + m; }
};
const $ = id => document.getElementById(id);
const video = $('vid'), pv = $('pv'), pc = pv.getContext('2d');
const cv = document.createElement('canvas'); cv.width = 4; cv.height = 3;
const c2 = cv.getContext('2d', { willReadFrequently: true });
const MIN_VALID_MS = 0, MAX_VALID_MS = 300, TIMEOUT_MS = 400;

let ctx = null, procNode = null, vtrack = null, camOk = false, autoActive = false,
    mode = 'idle', t0 = 0, cooldownUntil = 0, baseGrid = null, lockedGrid = null,
    results = [], loopOn = false, lastErr = '', rvfcOn = false, expCaps = null,
    lock60 = false, lastFrameTs = 0, measuredFps = 0, audioPeakHold = 0, lastJump = 0,
    calUntil = 0, calMicMax = 0, calJumpMax = 0, calMicWanted = false, calFlashWanted = false,
    zAudioT = 0, zFlashT = 0;

function getOffset() {
  const v = parseFloat($('calOffset').value);
  return isNaN(v) ? 0 : v;
}
function setOffset(v) {
  const clean = Math.round(v * 10) / 10;
  $('calOffset').value = clean;
  $('calBadge').textContent = (clean > 0 ? '+' : '') + clean.toFixed(1) + ' ms';
}
$('calOffset').addEventListener('input', () => setOffset(getOffset()));
$('calMinus').onclick = () => setOffset(getOffset() - 1);
$('calPlus').onclick = () => setOffset(getOffset() + 1);
$('calZero').onclick = () => setOffset(0);

function setState(m, txt) {
  mode = m; const s = $('state'); s.textContent = txt;
  s.className = m === 'running' ? 'run' : m === 'done' ? 'done' : (m === 'cal' || m === 'zcal') ? 'cal' : '';
}
function fmt(ms) { return (ms / 1000).toFixed(3) + '<small> s</small>'; }

function thr() {
  const sSens = +$('sthr').value, fSens = +$('fthr').value;
  const sThresh = ((101 - sSens) / 100) * 0.5;
  const fThresh = Math.max(2, Math.round((101 - fSens) * 0.8));
  return { s: sThresh, f: fThresh, sSens, fSens };
}

function updUI() {
  const t = thr();
  $('st').style.left = (t.s / 0.5 * 100) + '%';
  $('ft').style.left = Math.min(100, t.f / 80 * 100) + '%';
  $('sv').textContent = t.sSens + '%';
  $('fv').textContent = t.fSens + '%';
}
['sthr', 'fthr'].forEach(id => $(id).addEventListener('input', updUI));
updUI();

function startCal(mic, flash) {
  if (!autoActive) return;
  calMicWanted = mic; calFlashWanted = flash;
  calMicMax = 0; calJumpMax = 0;
  calUntil = performance.now() + 450;
  setState('cal', 'Calibrating noise & light…');
}
$('autoMicBtn').onclick = () => { if (!autoActive) { calMicWanted = true; arm(); } else startCal(true, false); };
$('autoFlashBtn').onclick = () => { if (!autoActive) { calFlashWanted = true; arm(); } else startCal(false, true); };

$('zeroCalBtn').onclick = async () => {
  if (!autoActive) await arm();
  if (!autoActive) return;
  zAudioT = 0; zFlashT = 0;
  setState('zcal', 'Click light switch / flashlight once…');
};

function clampExpMs(v) { const n = parseFloat(v); return isNaN(n) ? 8 : Math.min(40, Math.max(0.5, n)); }

async function applyExposure() {
  const info = $('expinfo'), m = $('expmode').value;
  $('exprow').style.display = m === 'manual' ? 'block' : 'none';
  if ($('expNum')) $('expv').textContent = clampExpMs($('expNum').value).toFixed(1) + ' ms';
  if (!vtrack) return;
  let caps = {};
  try { caps = vtrack.getCapabilities ? vtrack.getCapabilities() : {}; } catch (e) {}
  try { await vtrack.applyConstraints({ frameRate: lock60 ? { min: 55, ideal: 60 } : { ideal: 60 } }); }
  catch (e) { try { await vtrack.applyConstraints({ frameRate: { ideal: 60 } }); } catch (e2) {} }
  const advLocks = {};
  if ((caps.focusMode || []).includes('manual')) advLocks.focusMode = 'manual';
  else if ((caps.focusMode || []).includes('single-shot')) advLocks.focusMode = 'single-shot';
  if ((caps.whiteBalanceMode || []).includes('manual')) advLocks.whiteBalanceMode = 'manual';
  const okManual = caps.exposureTime && (caps.exposureMode || []).includes('manual');
  if (!okManual) {
    expCaps = null; $('exprow').style.display = 'none';
    if (caps.exposureCompensation) advLocks.exposureCompensation = caps.exposureCompensation.min;
    try { if (Object.keys(advLocks).length) await vtrack.applyConstraints({ advanced: [advLocks] }); } catch (e) {}
    const st = vtrack.getSettings ? vtrack.getSettings() : {};
    info.textContent = 'Manual shutter N/A (min EV' + (st.frameRate ? ', ' + Math.round(st.frameRate) + ' fps' : '') + ').';
    return;
  }
  const et = caps.exposureTime, sl = $('exp'), num = $('expNum');
  const minMs = Math.min(40, Math.max(0.5, et.min / 10)), maxMs = Math.max(minMs, Math.min(40, et.max / 10));
  if (!expCaps) {
    sl.min = minMs; sl.max = maxMs; sl.step = 0.5;
    if (num) { num.min = minMs; num.max = maxMs; num.step = 0.5; }
    const v0 = Math.min(maxMs, Math.max(minMs, 8)); sl.value = v0; if (num) num.value = v0;
  }
  expCaps = et;
  const curVal = num ? clampExpMs(num.value) : clampExpMs(sl.value);
  const safeMin = Math.min(et.max, Math.max(et.min, 15));
  const manUnits = Math.min(et.max, Math.max(et.min, Math.round(curVal * 10)));
  $('expv').textContent = (m === 'min' ? (safeMin / 10).toFixed(2) : curVal.toFixed(1)) + ' ms';
  const expConstraint = m === 'auto' ? { exposureMode: 'continuous' } : { exposureMode: 'manual', exposureTime: m === 'min' ? safeMin : manUnits };
  if (m !== 'auto' && caps.iso) expConstraint.iso = Math.round(caps.iso.min + (caps.iso.max - caps.iso.min) * 0.85);
  try {
    await vtrack.applyConstraints({ advanced: [Object.assign(advLocks, expConstraint)] });
    const st = vtrack.getSettings();
    info.textContent = 'Shutter: ' + (st.exposureTime != null ? (st.exposureTime / 10).toFixed(2) + ' ms' : 'auto')
      + (st.iso != null ? ' · ISO ' + Math.round(st.iso) : '') + (st.frameRate ? ' · ' + Math.round(st.frameRate) + ' fps' : '');
  } catch (e) { info.textContent = 'Exposure err: ' + (e.name || e.message); }
}

$('expmode').addEventListener('input', applyExposure);
$('exp').addEventListener('input', () => { if ($('expNum')) $('expNum').value = $('exp').value; applyExposure(); });
if ($('expNum')) {
  $('expNum').addEventListener('input', () => { if (+$('expNum').value > 40) $('expNum').value = 40; $('exp').value = clampExpMs($('expNum').value); applyExposure(); });
  $('expNum').addEventListener('blur', () => { const c = clampExpMs($('expNum').value); $('expNum').value = c; $('exp').value = c; applyExposure(); });
}

function gum(c) {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return Promise.reject(new Error('No mediaDevices (HTTPS required)'));
  return Promise.race([navigator.mediaDevices.getUserMedia(c), new Promise((_, rej) => setTimeout(() => rej(new Error('Timeout (10s)')), 10000))]);
}
