const video = $('vid'), pv = $('pv'), pc = pv ? pv.getContext('2d') : null;
const cv = document.createElement('canvas'); cv.width = 4; cv.height = 3;
const c2 = cv.getContext('2d', { willReadFrequently: true });

function clampExpMs(v) { const n = parseFloat(v); return isNaN(n) ? 8 : Math.min(40, Math.max(0.5, n)); }

async function applyExposure() {
  const info = $('expinfo'), m = $('expmode') ? $('expmode').value : 'min';
  const isoSel = $('isomode') ? $('isomode').value : '0.45';
  if ($('exprow')) $('exprow').style.display = m === 'manual' ? 'block' : 'none';
  if ($('expNum') && $('expv')) $('expv').textContent = clampExpMs($('expNum').value).toFixed(1) + ' ms';
  if (!S.vtrack) return;
  let caps = {};
  try { caps = S.vtrack.getCapabilities ? S.vtrack.getCapabilities() : {}; } catch (e) {}
  try { await S.vtrack.applyConstraints({ frameRate: S.lock60 ? { min: 55, ideal: 60 } : { ideal: 60 } }); }
  catch (e) { try { await S.vtrack.applyConstraints({ frameRate: { ideal: 60 } }); } catch (e2) {} }
  const advLocks = {};
  if ((caps.focusMode || []).includes('manual')) advLocks.focusMode = 'manual';
  else if ((caps.focusMode || []).includes('single-shot')) advLocks.focusMode = 'single-shot';
  if ((caps.whiteBalanceMode || []).includes('manual')) advLocks.whiteBalanceMode = 'manual';
  const okManual = caps.exposureTime && (caps.exposureMode || []).includes('manual');
  if (!okManual) {
    S.expCaps = null; if ($('exprow')) $('exprow').style.display = 'none';
    if (caps.exposureCompensation) advLocks.exposureCompensation = caps.exposureCompensation.min;
    try { if (Object.keys(advLocks).length) await S.vtrack.applyConstraints({ advanced: [advLocks] }); } catch (e) {}
    const st = S.vtrack.getSettings ? S.vtrack.getSettings() : {};
    if (info) info.textContent = 'Manual shutter N/A (min EV' + (st.frameRate ? ', ' + Math.round(st.frameRate) + ' fps' : '') + ').';
    return;
  }
  const et = caps.exposureTime, sl = $('exp'), num = $('expNum');
  const minMs = Math.min(40, Math.max(0.5, et.min / 10)), maxMs = Math.max(minMs, Math.min(40, et.max / 10));
  if (!S.expCaps) {
    sl.min = minMs; sl.max = maxMs; sl.step = 0.5;
    if (num) { num.min = minMs; num.max = maxMs; num.step = 0.5; }
    const v0 = Math.min(maxMs, Math.max(minMs, 8)); sl.value = v0; if (num) num.value = v0;
  }
  S.expCaps = et;
  const curVal = num ? clampExpMs(num.value) : clampExpMs(sl.value);
  // exposureTime is in 0.1 ms units: 40 = 4 ms (v1.13 intended 4 ms but wrote 4 units = 0.4 ms)
  const safeMin = Math.min(et.max, Math.max(et.min, 40));
  const manUnits = Math.min(et.max, Math.max(et.min, Math.round(curVal * 10)));
  if ($('expv')) $('expv').textContent = (m === 'min' ? (safeMin / 10).toFixed(2) : curVal.toFixed(1)) + ' ms';
  const expConstraint = m === 'auto' ? { exposureMode: 'continuous' } : { exposureMode: 'manual', exposureTime: m === 'min' ? safeMin : manUnits };
  const safeApply = c => Promise.race([S.vtrack.applyConstraints({ advanced: [c] }), new Promise((_, rej) => setTimeout(() => rej(new Error('Driver timeout')), 1500))]);
  try {
    await safeApply(Object.assign(advLocks, expConstraint));
    if (isoSel !== 'auto') {
      if (!caps.iso) appLog('ISO not supported by camera (no iso capability reported)', 'CAM');
      else {
        const ratio = parseFloat(isoSel);
        const isoVal = Math.round(caps.iso.min + (caps.iso.max - caps.iso.min) * ratio);
        if (!isNaN(ratio)) {
          try { await safeApply({ iso: isoVal }); }
          catch (eIso) { appLog('ISO ' + isoVal + ' rejected: ' + (eIso.name || eIso.message), 'CAM_ERR'); }
        }
      }
    }
    const st = S.vtrack.getSettings();
    if (info) info.textContent = 'Shutter: ' + (st.exposureTime != null ? (st.exposureTime / 10).toFixed(2) + ' ms' : 'auto')
      + (st.iso != null ? ' · ISO ' + Math.round(st.iso) : '') + (st.frameRate ? ' · ' + Math.round(st.frameRate) + ' fps' : '');
  } catch (e) {
    if (info) info.textContent = 'Exposure err: ' + (e.name || e.message);
    appLog('Exposure ' + m + ' rejected: ' + (e.name || e.message), 'CAM_ERR');
  }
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
  if (S.vtrack) { try { S.vtrack.stop(); } catch (e) {} S.vtrack = null; }
  S.lastFrameTs = 0; S.measuredFps = 0;
  let constraints = {
    video: {
      facingMode: { ideal: 'environment' },
      width: { ideal: S.lock60 ? 320 : 640, max: 1280 },
      height: { ideal: S.lock60 ? 240 : 480, max: 720 },
      frameRate: S.lock60 ? { ideal: 60, min: 55 } : { ideal: 60, min: 30 }
    }
  };
  // Try tiers in order; log each failure so a silent drop to 30 FPS is visible in the log.
  const tryTier = async (label, c) => {
    try {
      const s = await gum(c);
      appLog('Camera tier OK: ' + label, 'CAM');
      return s;
    } catch (err) {
      appLog('Camera tier failed: ' + label + ' (' + (err.name || err.message) + ')', 'CAM');
      return null;
    }
  };
  const envFacing = { ideal: 'environment' };
  let vs = await tryTier(S.lock60 ? '320x240 @60 (min 55)' : '640x480 @30-60', constraints);
  if (!vs && S.lock60) {
    vs = await tryTier('640x480 @60 (min 55)', {
      video: { facingMode: envFacing, width: { ideal: 640, max: 1280 }, height: { ideal: 480, max: 720 }, frameRate: { ideal: 60, min: 55 } }
    });
  }
  if (!vs) {
    vs = await tryTier('320x240 @30 (min 30)', {
      video: { facingMode: envFacing, width: { ideal: 320, max: 640 }, height: { ideal: 240, max: 480 }, frameRate: { ideal: 30, min: 30 } }
    });
  }
  if (!vs) {
    vs = await gum({ video: { facingMode: envFacing, frameRate: { ideal: 30 } } });
    appLog('Camera tier OK: unconstrained fallback', 'CAM');
  }
  video.srcObject = vs; await video.play();
  S.vtrack = vs.getVideoTracks()[0]; S.camOk = true; S.expCaps = null;
  await applyExposure();
  try {
    const st = S.vtrack.getSettings();
    appLog('Camera settings: ' + (st.width || '?') + 'x' + (st.height || '?') + ' @' + (st.frameRate ? Math.round(st.frameRate) : '?') + 'fps, exposure=' + (st.exposureTime != null ? (st.exposureTime / 10).toFixed(1) + 'ms' : 'auto') + ', ISO=' + (st.iso != null ? Math.round(st.iso) : 'auto'), 'CAM');
  } catch (e) {}
}
const initFpsBtn = $('fpsLockBtn');
if (initFpsBtn) {
  initFpsBtn.classList.toggle('active60', S.lock60);
  initFpsBtn.textContent = S.lock60 ? '60 FPS Lock: ON' : 'Lock 60 FPS (320×240)';
}
on('fpsLockBtn', 'click', async () => {
  S.lock60 = !S.lock60; const b = $('fpsLockBtn');
  b.classList.toggle('active60', S.lock60);
  b.textContent = S.lock60 ? '60 FPS Lock: ON' : 'Lock 60 FPS (320×240)';
  if (S.camOk) { try { await startCameraStream(); } catch (e) { if ($('fpsInfo')) $('fpsInfo').textContent = 'Switch failed'; } }
});

function setupContinuousAudio(stream) {
  const src = S.ctx.createMediaStreamSource(stream);
  S.procNode = S.ctx.createScriptProcessor(256, 1, 1);
  const muteGain = S.ctx.createGain(); muteGain.gain.value = 0;
  S.procNode.onaudioprocess = (ev) => {
    const input = ev.inputBuffer.getChannelData(0);
    let pk = 0;
    for (let i = 0; i < input.length; i++) { const a = Math.abs(input[i]); if (a > pk) pk = a; }
    if (pk > S.audioPeakHold) S.audioPeakHold = pk;
    if (S.mode === 'idle') S.micFloor = S.micFloor * 0.96 + pk * 0.04;
    if (!S.autoActive) {
      if (pk >= thr().s && S.mode === 'idle') {
        const st = $('state');
        if (st && st.textContent !== 'Click "Start test" first!') {
          st.textContent = 'Click "Start test" first!';
          setTimeout(() => { if (S.mode === 'idle') setState('idle', 'Ready'); }, 2000);
        }
      }
      return;
    }
    const currentThr = thr().s;
    if (pk < currentThr) {
      S.prevAudioPk = pk;
      return;
    }
    const audioJump = pk - (S.prevAudioPk || 0);
    S.prevAudioPk = pk;

    // Reject slow rising drone/hum if it doesn't have an impulsive click onset
    if (audioJump < 0.03 && pk < S.micFloor * 3.5 + 0.12) {
      return;
    }

    const now = performance.now();
    if (S.mode === 'armed') {
      // Guard against false 0 ms: if the screen is already bright/flashing, do not start stopwatch
      // Reject only sounds that arrive more than 60 ms after the flash began. The click that
      // triggers the flash (keyboard/mouse) is heard after the OLED has already lit up, so a
      // flash that is still fresh must not block it.
      const flashAgeMs = S.isScreenFlashing ? now - (S.flashStartTs || 0) : 0;
      if (flashAgeMs > 60) {
        appLog('Sound ignored: screen already flashing for ' + flashAgeMs.toFixed(0) + ' ms (lastJump=' + S.lastJump.toFixed(1) + ')', 'TEST_REJECT');
        return;
      }
      appLog('Sound detected! Starting stopwatch... (pk=' + pk.toFixed(3) + ' >= thr=' + currentThr.toFixed(3) + ')', 'TEST');
      start(now);
    }
    else if (S.mode === 'zcal') {
      appLog('Sound recorded for calibration at ' + now.toFixed(0) + ' (pk=' + pk.toFixed(3) + ')', 'CAL_AUDIO');
      zcalOnAudio(now, pk);
    }
  };
  src.connect(S.procNode); S.procNode.connect(muteGain); muteGain.connect(S.ctx.destination);
}
