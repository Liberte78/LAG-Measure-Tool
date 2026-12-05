window.onerror = (m, u, l) => {
  const e = document.getElementById('err');
  if (e) { e.style.display = 'block'; e.textContent = 'JS Error (line ' + l + '): ' + m; }
};
const $ = id => document.getElementById(id);
const on = (id, ev, fn) => { const el = $(id); if (el) el.addEventListener(ev, fn); };
const video = $('vid'), pv = $('pv'), pc = pv ? pv.getContext('2d') : null;
const cv = document.createElement('canvas'); cv.width = 4; cv.height = 3;
const c2 = cv.getContext('2d', { willReadFrequently: true });
const MIN_VALID_MS = 0, MAX_VALID_MS = 300, TIMEOUT_MS = 400, ZCAL_PAIR_MS = 450;

let ctx = null, procNode = null, vtrack = null, camOk = false, autoActive = false,
    mode = 'idle', t0 = 0, cooldownUntil = 0, baseGrid = null, lockedGrid = null,
    results = [], loopOn = false, lastErr = '', rvfcOn = false, expCaps = null,
    lock60 = false, lastFrameTs = 0, measuredFps = 0, audioPeakHold = 0, lastJump = 0,
    zAudioT = 0, zFlashT = 0, zSamples = [], zArmAfter = 0, zState = null, zBaseLum = null, zPrevOffset = 0,
    micFloor = 0.015, lumFloor = 4, lastAdaptTs = 0, manualMicUntil = 0, manualFlashUntil = 0;

function getOffset() {
  const el = $('calOffset'), v = el ? parseFloat(el.value) : 0;
  return isNaN(v) ? 0 : v;
}
function setOffset(v) {
  const clean = Math.round(v * 10) / 10;
  if ($('calOffset')) $('calOffset').value = clean;
  const b = $('calBadge');
  if (b) {
    b.textContent = (clean > 0 ? '+' : '') + clean.toFixed(1) + ' ms';
    b.style.color = clean < 0 ? 'var(--bad)' : clean > 0 ? 'var(--ok)' : 'var(--ac2)';
  }
}
on('calOffset', 'input', () => setOffset(getOffset()));
on('calMinus', 'click', () => setOffset(getOffset() - 1));
on('calPlus', 'click', () => setOffset(getOffset() + 1));
on('calZero', 'click', () => { setOffset(0); zSamples = []; if ($('zPrompt')) $('zPrompt').style.display = 'none'; });

function setZeroUI(active) {
  const b = $('zeroCalBtn'), c = $('zcalCard');
  if (b) { b.classList.toggle('active60', active); b.classList.toggle('on', !active); b.textContent = active ? 'Cancel Zero-Cal' : 'Zero-Cal'; }
  if (c) c.classList.toggle('cal-on', active);
}

function setState(m, txt) {
  mode = m; const s = $('state');
  if (s) { s.textContent = txt; s.className = m === 'running' ? 'run' : m === 'done' ? 'done' : m === 'zcal' ? 'cal' : ''; }
  setZeroUI(m === 'zcal');
}
function fmt(ms) { return (ms / 1000).toFixed(3) + '<small> s</small>'; }

function thr() {
  const sSens = $('sthr') ? +$('sthr').value : 80;
  const fSens = $('fthr') ? +$('fthr').value : 78;
  return { s: ((101 - sSens) / 100) * 0.5, f: Math.max(2, Math.round((101 - fSens) * 0.8)), sSens, fSens };
}

function updUI() {
  const t = thr();
  if ($('st')) $('st').style.left = (t.s / 0.5 * 100) + '%';
  if ($('ft')) $('ft').style.left = Math.min(100, t.f / 80 * 100) + '%';
  if ($('sb')) $('sb').style.width = Math.min(100, micFloor / 0.5 * 100) + '%';
  if ($('fb')) $('fb').style.width = Math.min(100, lumFloor / 80 * 100) + '%';
  if ($('sv')) $('sv').textContent = t.sSens + '%';
  if ($('fv')) $('fv').textContent = t.fSens + '%';
  if ($('sbg')) $('sbg').textContent = 'Floor: ' + Math.round(micFloor / 0.5 * 100) + '%';
  if ($('fbg')) $('fbg').textContent = 'Floor: ' + Math.round(lumFloor / 80 * 100) + '%';
}
on('sthr', 'input', () => { manualMicUntil = performance.now() + 8000; updUI(); });
on('fthr', 'input', () => { manualFlashUntil = performance.now() + 8000; updUI(); });
updUI();

async function beginZeroCal() {
  zPrevOffset = getOffset();
  if ($('zPrompt')) $('zPrompt').style.display = 'none';
  if (!autoActive) await arm();
  if (!autoActive) return;
  zAudioT = 0; zFlashT = 0; zSamples = []; zState = null; zBaseLum = null;
  zArmAfter = performance.now() + 600;
  $('time').innerHTML = fmt(0);
  if ($('zcalNote')) $('zcalNote').textContent = 'Switch light ON / OFF loudly every ~3 s until 3 similar samples match.';
  setState('zcal', 'ZERO-CAL (0/3): Switch light ON/OFF…');
}

on('zeroCalBtn', 'click', () => {
  if (mode === 'zcal') {
    zAudioT = 0; zFlashT = 0;
    if ($('zcalNote')) $('zcalNote').textContent = 'Subtracted from measured lag. Flip light switch ON/OFF 3× to auto-calibrate.';
    setState('armed', 'Zero-Cal cancelled'); return;
  }
  beginZeroCal();
});
on('zKeepBtn', 'click', () => {
  if ($('zPrompt')) $('zPrompt').style.display = 'none';
  if ($('zcalNote')) $('zcalNote').textContent = 'Offset saved (' + (getOffset() > 0 ? '+' : '') + getOffset().toFixed(1) + ' ms). Ready.';
  setState('armed', 'Listening for sound…');
});
on('zRetryBtn', 'click', () => { setOffset(zPrevOffset); beginZeroCal(); });
function clampExpMs(v) { const n = parseFloat(v); return isNaN(n) ? 8 : Math.min(40, Math.max(0.5, n)); }

async function applyExposure() {
  const info = $('expinfo'), m = $('expmode') ? $('expmode').value : 'min';
  const isoSel = $('isomode') ? $('isomode').value : '0.45';
  if ($('exprow')) $('exprow').style.display = m === 'manual' ? 'block' : 'none';
  if ($('expNum') && $('expv')) $('expv').textContent = clampExpMs($('expNum').value).toFixed(1) + ' ms';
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
    expCaps = null; if ($('exprow')) $('exprow').style.display = 'none';
    if (caps.exposureCompensation) advLocks.exposureCompensation = caps.exposureCompensation.min;
    try { if (Object.keys(advLocks).length) await vtrack.applyConstraints({ advanced: [advLocks] }); } catch (e) {}
    const st = vtrack.getSettings ? vtrack.getSettings() : {};
    if (info) info.textContent = 'Manual shutter N/A (min EV' + (st.frameRate ? ', ' + Math.round(st.frameRate) + ' fps' : '') + ').';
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
  if ($('expv')) $('expv').textContent = (m === 'min' ? (safeMin / 10).toFixed(2) : curVal.toFixed(1)) + ' ms';
  const expConstraint = m === 'auto' ? { exposureMode: 'continuous' } : { exposureMode: 'manual', exposureTime: m === 'min' ? safeMin : manUnits };
  if (caps.iso && isoSel !== 'auto') {
    const ratio = parseFloat(isoSel);
    if (!isNaN(ratio)) expConstraint.iso = Math.round(caps.iso.min + (caps.iso.max - caps.iso.min) * ratio);
  }
  try {
    await vtrack.applyConstraints({ advanced: [Object.assign(advLocks, expConstraint)] });
    const st = vtrack.getSettings();
    if (info) info.textContent = 'Shutter: ' + (st.exposureTime != null ? (st.exposureTime / 10).toFixed(2) + ' ms' : 'auto')
      + (st.iso != null ? ' · ISO ' + Math.round(st.iso) : '') + (st.frameRate ? ' · ' + Math.round(st.frameRate) + ' fps' : '');
  } catch (e) { if (info) info.textContent = 'Exposure err: ' + (e.name || e.message); }
}

on('expmode', 'input', applyExposure);
on('isomode', 'input', applyExposure);
on('exp', 'input', () => { if ($('expNum')) $('expNum').value = $('exp').value; applyExposure(); });
on('expNum', 'input', () => { if (+$('expNum').value > 40) $('expNum').value = 40; if ($('exp')) $('exp').value = clampExpMs($('expNum').value); applyExposure(); });
on('expNum', 'blur', () => { const c = clampExpMs($('expNum').value); $('expNum').value = c; if ($('exp')) $('exp').value = c; applyExposure(); });

function gum(c) {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return Promise.reject(new Error('No mediaDevices (HTTPS required)'));
  return Promise.race([navigator.mediaDevices.getUserMedia(c), new Promise((_, rej) => setTimeout(() => rej(new Error('Timeout (10s)')), 10000))]);
}

async function startCameraStream() {
  if (vtrack) { try { vtrack.stop(); } catch (e) {} vtrack = null; }
  lastFrameTs = 0; measuredFps = 0;
  const constraints = lock60
    ? { video: { facingMode: { ideal: 'environment' }, width: { ideal: 320, max: 640 }, height: { ideal: 240, max: 480 }, frameRate: { min: 55, ideal: 60 } } }
    : { video: { facingMode: { ideal: 'environment' }, width: { ideal: 640 }, frameRate: { ideal: 60 } } };
  let vs;
  try { vs = await gum(constraints); } catch (e) { vs = await gum({ video: { facingMode: { ideal: 'environment' }, frameRate: { ideal: 60 } } }); }
  video.srcObject = vs; await video.play();
  vtrack = vs.getVideoTracks()[0]; camOk = true; expCaps = null;
  await applyExposure();
}

on('fpsLockBtn', 'click', async () => {
  lock60 = !lock60; const b = $('fpsLockBtn');
  b.classList.toggle('active60', lock60);
  b.textContent = lock60 ? '60 FPS Lock: ON' : 'Lock 60 FPS (320×240)';
  if (camOk) { try { await startCameraStream(); } catch (e) { if ($('fpsInfo')) $('fpsInfo').textContent = 'Switch failed'; } }
});

function setupContinuousAudio(stream) {
  const src = ctx.createMediaStreamSource(stream);
  procNode = ctx.createScriptProcessor(256, 1, 1);
  const muteGain = ctx.createGain(); muteGain.gain.value = 0;
  procNode.onaudioprocess = (ev) => {
    const input = ev.inputBuffer.getChannelData(0);
    let pk = 0;
    for (let i = 0; i < input.length; i++) { const a = Math.abs(input[i]); if (a > pk) pk = a; }
    if (pk > audioPeakHold) audioPeakHold = pk;
    if (mode === 'armed' || mode === 'idle') micFloor = micFloor * 0.96 + pk * 0.04;
    if (!autoActive || pk < thr().s) return;
    const now = performance.now();
    if (mode === 'armed') start(now);
    else if (mode === 'zcal' && now >= zArmAfter && !zAudioT) { zAudioT = now; checkZeroCal(); }
  };
  src.connect(procNode); procNode.connect(muteGain); muteGain.connect(ctx.destination);
}
async function arm() {
  const b = $('autoBtn');
  if (autoActive && mode !== 'zcal') {
    autoActive = false; if (b) { b.textContent = 'Start test'; b.classList.add('p'); }
    setState('idle', 'Stopped'); return;
  }
  lastErr = ''; if ($('err')) $('err').style.display = 'none'; setState('idle', 'Starting sensors…');
  if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive' });
  try { await ctx.resume(); } catch (e) {}
  if (!procNode) {
    try { setupContinuousAudio(await gum({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } })); }
    catch (e) { procNode = null; lastErr = 'MIC: ' + (e.name || e.message); }
  }
  if (!camOk) {
    try { await startCameraStream(); } catch (e) { camOk = false; lastErr += ' CAM: ' + (e.name || e.message); }
  }
  if (!procNode || !camOk) {
    if ($('err')) { $('err').style.display = 'block'; $('err').textContent = lastErr.trim() || 'Permission denied'; }
    setState('idle', 'Start failed'); return;
  }
  autoActive = true; if (b) { b.textContent = 'Stop test'; b.classList.remove('p'); }
  baseGrid = null; lockedGrid = null; if ($('time')) $('time').innerHTML = fmt(0);
  if (!loopOn) { loopOn = true; requestAnimationFrame(loop); }
  if (camOk && !rvfcOn && 'requestVideoFrameCallback' in video) {
    rvfcOn = true;
    const cb = (now, meta) => {
      if (lastFrameTs > 0 && now > lastFrameTs) {
        const instFps = 1000 / (now - lastFrameTs);
        measuredFps = measuredFps ? measuredFps * 0.85 + instFps * 0.15 : instFps;
        if ($('fpsInfo')) $('fpsInfo').textContent = '~' + Math.round(measuredFps) + ' fps (' + (1000 / measuredFps).toFixed(1) + ' ms/f)';
      }
      lastFrameTs = now;
      camStep(meta && meta.presentationTime ? meta.presentationTime : now);
      video.requestVideoFrameCallback(cb);
    };
    video.requestVideoFrameCallback(cb);
  }
  setState('armed', 'Listening for sound…');
}

function findConsistentTriple(arr) {
  if (arr.length < 3) return null;
  const s = arr.slice().sort((a, b) => a - b);
  for (let i = 0; i <= s.length - 3; i++) {
    if (s[i + 2] - s[i] <= 45) return (s[i] + s[i + 1] + s[i + 2]) / 3;
  }
  return null;
}

function checkZeroCal() {
  if (!zAudioT && !zFlashT) return;
  if (!zAudioT || !zFlashT) {
    setState('zcal', zFlashT ? 'ZERO-CAL: Light edge — waiting for click…' : 'ZERO-CAL: Click — waiting for light edge…');
    return;
  }
  const diff = zFlashT - zAudioT;
  zAudioT = 0; zFlashT = 0;
  if (Math.abs(diff) <= ZCAL_PAIR_MS) {
    zSamples.push(diff);
    if ($('time')) $('time').innerHTML = fmt(Math.abs(diff));
    try { navigator.vibrate && navigator.vibrate(50); } catch (e) {}
    zArmAfter = performance.now() + 450;
    const cand = findConsistentTriple(zSamples);
    if (cand !== null) {
      setOffset(cand);
      if ($('zPromptTxt')) $('zPromptTxt').textContent = 'Proposed offset: ' + (cand > 0 ? '+' : '') + cand.toFixed(1) + ' ms (3 similar samples). Keep?';
      if ($('zPrompt')) $('zPrompt').style.display = 'block';
      setState('done', 'Proposed offset: ' + (cand > 0 ? '+' : '') + cand.toFixed(1) + ' ms');
    } else {
      setState('zcal', 'ZERO-CAL (' + zSamples.length + '): ' + (diff > 0 ? '+' : '') + diff.toFixed(1) + ' ms — keep switching ON/OFF…');
    }
  } else {
    setState('zcal', 'ZERO-CAL: Unpaired (>450 ms) — switch ON/OFF again…');
  }
}

function camStep(frameTime) {
  if (!camOk || video.readyState < 2) return;
  const vw = video.videoWidth || 320, vh = video.videoHeight || 240;
  c2.drawImage(video, vw * 0.25, vh * 0.25, vw * 0.5, vh * 0.5, 0, 0, 4, 3);
  const d = c2.getImageData(0, 0, 4, 3).data;
  const ref = (mode === 'running' && lockedGrid) ? lockedGrid : baseGrid;
  let j1 = 0, j2 = 0, j3 = 0, sr = 0, sg = 0, sb = 0, sumLum = 0;
  const cur = new Float32Array(12);
  for (let i = 0; i < 12; i++) {
    const p = i * 4, r = d[p], g = d[p + 1], b = d[p + 2];
    sr += r; sg += g; sb += b;
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    cur[i] = lum; sumLum += lum;
    if (ref) {
      const j = Math.abs(lum - ref[i]);
      if (j > j1) { j3 = j2; j2 = j1; j1 = j; }
      else if (j > j2) { j3 = j2; j2 = j; }
      else if (j > j3) { j3 = j; }
    }
  }
  const avgLum = sumLum / 12;
  const jumpScore = ref ? (j1 + j2 + j3) / 3 : 0;
  lastJump = jumpScore;
  if (mode === 'armed' || mode === 'idle') lumFloor = lumFloor * 0.92 + jumpScore * 0.08;
  if ($('fl')) $('fl').style.width = Math.min(100, jumpScore / 80 * 100) + '%';

  const ft = frameTime || performance.now();
  if (autoActive && mode === 'zcal') {
    if (zBaseLum === null) zBaseLum = avgLum;
    const stepThr = Math.max(8, thr().f * 0.85);
    if (ft >= zArmAfter && !zFlashT && Math.abs(avgLum - zBaseLum) >= stepThr) {
      const nextState = avgLum > zBaseLum ? 'bright' : 'dark';
      if (nextState !== zState) { zState = nextState; zFlashT = ft; zBaseLum = avgLum; checkZeroCal(); }
    } else if (Math.abs(avgLum - zBaseLum) < stepThr * 0.4) {
      zBaseLum = zBaseLum * 0.9 + avgLum * 0.1;
    }
  } else if (autoActive && mode === 'running' && jumpScore >= thr().f) {
    finish(ft);
  }

  if (!baseGrid) baseGrid = cur;
  else if (mode === 'armed' || mode === 'idle' || mode === 'zcal' || mode === 'cooldown') {
    for (let i = 0; i < 12; i++) baseGrid[i] = baseGrid[i] * 0.82 + cur[i] * 0.18;
  }
  if (pc) { pc.fillStyle = 'rgb(' + ((sr / 12) | 0) + ',' + ((sg / 12) | 0) + ',' + ((sb / 12) | 0) + ')'; pc.fillRect(0, 0, 88, 66); }
}

function loop() {
  const now = performance.now();
  if ($('sl')) $('sl').style.width = Math.min(100, audioPeakHold / 0.5 * 100) + '%';
  audioPeakHold *= 0.65;
  if (!rvfcOn) camStep(now);

  if (autoActive && (mode === 'armed' || mode === 'idle') && now - lastAdaptTs > 1500) {
    lastAdaptTs = now;
    if (now > manualMicUntil && $('sthr')) {
      const targetS = Math.min(0.45, Math.max(0.025, micFloor * 2.2 + 0.015));
      $('sthr').value = Math.min(97, Math.max(10, Math.round(101 - (targetS / 0.5) * 100)));
    }
    if (now > manualFlashUntil && $('fthr')) {
      const targetF = Math.min(72, Math.max(8, Math.round(lumFloor * 2.4 + 8)));
      $('fthr').value = Math.min(95, Math.max(10, Math.round(101 - targetF / 0.8)));
    }
  }
  updUI();

  if (autoActive) {
    if (mode === 'zcal' && (zAudioT || zFlashT)) {
      if (now - (zAudioT || zFlashT) > ZCAL_PAIR_MS) {
        zAudioT = 0; zFlashT = 0;
        setState('zcal', 'ZERO-CAL (' + zSamples.length + '): Switch light ON/OFF…');
      }
    } else if (mode === 'cooldown' && now >= cooldownUntil) {
      setState('armed', 'Listening for sound…');
    } else if (mode === 'running') {
      const elapsed = Math.max(0, (now - t0) - getOffset());
      if ($('time')) $('time').innerHTML = fmt(elapsed);
      if (now - t0 > TIMEOUT_MS) { if ($('time')) $('time').innerHTML = fmt(0); cooldownUntil = now + 150; setState('cooldown', 'No flash (>400 ms) — reset'); }
    }
  }
  requestAnimationFrame(loop);
}

function start(now) { t0 = now || performance.now(); lockedGrid = baseGrid ? new Float32Array(baseGrid) : null; setState('running', 'Sound! Waiting for flash…'); }

function finish(now) {
  const rawDt = (now || performance.now()) - t0;
  const dt = Math.max(0, rawDt - getOffset());
  if ($('time')) $('time').innerHTML = fmt(dt);
  cooldownUntil = performance.now() + 180;
  if (dt >= MIN_VALID_MS && dt <= MAX_VALID_MS) {
    setState('done', 'Hit: ' + dt.toFixed(1) + ' ms');
    try { navigator.vibrate && navigator.vibrate(60); } catch (e) {}
    results.push(dt); renderHist();
  } else {
    setState('cooldown', 'Ignored (' + dt.toFixed(1) + ' ms)');
  }
  mode = 'cooldown';
}

function renderHist() {
  const n = results.length;
  if ($('empty')) $('empty').style.display = n ? 'none' : 'block';
  if (!n) {
    if ($('lastPill')) $('lastPill').textContent = 'Last: —';
    if ($('minRes')) $('minRes').textContent = '—';
    if ($('top5Res')) $('top5Res').textContent = '—';
    if ($('trimRes')) $('trimRes').textContent = '—';
    if ($('top5Label')) $('top5Label').textContent = 'Top 5% Avg';
    if ($('trimLabel')) $('trimLabel').textContent = 'Trimmed 1%';
    if ($('hist')) $('hist').innerHTML = ''; return;
  }
  const sorted = results.slice().sort((a, b) => a - b);
  if ($('lastPill')) $('lastPill').textContent = 'Last: ' + results[n - 1].toFixed(1) + ' ms';
  if ($('minRes')) $('minRes').textContent = sorted[0].toFixed(1) + ' ms';
  const k5 = Math.max(1, Math.ceil(n * 0.05));
  if ($('top5Label')) $('top5Label').textContent = 'Top 5% (' + k5 + ')';
  if ($('top5Res')) $('top5Res').textContent = (sorted.slice(0, k5).reduce((a, b) => a + b, 0) / k5).toFixed(1) + ' ms';
  const cut = n >= 5 ? Math.max(1, Math.floor(n * 0.01)) : 0;
  const trimmed = cut > 0 ? sorted.slice(cut, n - cut) : sorted;
  if ($('trimLabel')) $('trimLabel').textContent = cut > 0 ? 'Trimmed (-' + (cut * 2) + ')' : 'Trimmed 1%';
  if ($('trimRes')) $('trimRes').textContent = (trimmed.reduce((a, b) => a + b, 0) / trimmed.length).toFixed(1) + ' ms';
  const cutoff5 = sorted[k5 - 1];
  if ($('hist')) $('hist').innerHTML = results.slice().reverse().map((r, i) => {
    const num = n - i;
    return '<li>#' + num + ': ' + r.toFixed(1) + ' ms' + (r <= cutoff5 ? ' ★' : '') + '</li>';
  }).join('');
}

on('autoBtn', 'click', arm);
on('reset', 'click', () => {
  results = []; baseGrid = null; lockedGrid = null; renderHist(); if ($('time')) $('time').innerHTML = fmt(0);
  setState(autoActive ? 'armed' : 'idle', autoActive ? 'Counter reset — listening…' : 'Ready');
});

