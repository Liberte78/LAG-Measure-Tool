async function arm() {
  const b = $('autoBtn');
  if (S.autoActive && S.mode !== 'zcal' && S.mode !== 'zhold') {
    S.autoActive = false;
    releaseWakeLock();
    if (b) { b.textContent = 'Start test'; b.classList.add('p'); }
    setState('idle', 'Stopped');
    return;
  }
  S.lastErr = '';
  if ($('err')) $('err').style.display = 'none';
  setState('idle', 'Starting sensors…');
  if (!S.ctx) S.ctx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive' });
  try { await S.ctx.resume(); } catch (e) {}
  if (!S.procNode) {
    try { setupContinuousAudio(await gum({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } })); }
    catch (e) { S.procNode = null; S.lastErr = 'MIC: ' + (e.name || e.message); }
  }
  S.autoActive = true;
  S.cooldownUntil = 0;
  appLog('Test armed, listening for sound...', 'ARM');
  await requestWakeLock();
  if (b) { b.textContent = 'Stop test'; b.classList.remove('p'); }
  S.baseGrid = null; S.lockedGrid = null;
  if ($('time')) $('time').innerHTML = fmt(0);
  if (!S.loopOn) { S.loopOn = true; requestAnimationFrame(loop); }
  if (!S.camOk) {
    try { await startCameraStream(); }
    catch (e) { S.camOk = false; S.lastErr += ' CAM: ' + (e.name || e.message); }
  }
  if (!S.procNode || !S.camOk) {
    S.autoActive = false;
    if (b) { b.textContent = 'Start test'; b.classList.add('p'); }
    if ($('err')) { $('err').style.display = 'block'; $('err').textContent = S.lastErr.trim() || 'Permission denied'; }
    setState('idle', 'Start failed');
    return;
  }
  if (S.camOk && !S.rvfcOn && 'requestVideoFrameCallback' in video) {
    S.rvfcOn = true;
    const cb = (now, meta) => {
      if (S.lastFrameTs > 0 && now > S.lastFrameTs) {
        const instFps = 1000 / (now - S.lastFrameTs);
        S.measuredFps = S.measuredFps ? S.measuredFps * 0.85 + instFps * 0.15 : instFps;
        if ($('fpsInfo')) {
          let memStr = '';
          if (performance.memory) {
            const memMb = (performance.memory.usedJSHeapSize / 1048576).toFixed(1);
            memStr = ' · Heap: ' + memMb + ' MB';
          }
          $('fpsInfo').textContent = '~' + Math.round(S.measuredFps) + ' fps (' + (1000 / S.measuredFps).toFixed(1) + ' ms/f)' + memStr;
        }
      }
      S.lastFrameTs = now;
      camStep(now);
      video.requestVideoFrameCallback(cb);
    };
    video.requestVideoFrameCallback(cb);
  }
  setState('armed', 'Listening for sound…');
}

function camStep(frameTime) {
  if (!S.camOk || video.readyState < 2) return;
  const vw = video.videoWidth || 320, vh = video.videoHeight || 240;
  c2.drawImage(video, vw * 0.25, vh * 0.25, vw * 0.5, vh * 0.5, 0, 0, 4, 3);
  const d = c2.getImageData(0, 0, 4, 3).data;
  const ref = (S.mode === 'running' && S.lockedGrid) ? S.lockedGrid : S.baseGrid;
  const refAvg = (S.mode === 'running' && S.lockedAvgLum != null) ? S.lockedAvgLum : S.baseAvgLum;
  let j1 = 0, j2 = 0, j3 = 0, sr = 0, sg = 0, sb = 0, sumLum = 0;
  const cur = S.curGrid || (S.curGrid = new Float32Array(12));
  for (let i = 0; i < 12; i++) {
    const p = i * 4, r = d[p], g = d[p + 1], b = d[p + 2];
    sr += r; sg += g; sb += b;
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    cur[i] = lum; sumLum += lum;
    if (ref) {
      const j = (S.mode === 'running') ? Math.max(0, lum - ref[i]) : Math.abs(lum - ref[i]);
      if (j > j1) { j3 = j2; j2 = j1; j1 = j; }
      else if (j > j2) { j3 = j2; j2 = j; }
      else if (j > j3) { j3 = j; }
    }
  }
  const avgLum = sumLum / 12;
  const jumpScore = ref ? (j1 + j2) / 2 : 0;
  const overallJump = refAvg != null ? Math.max(0, avgLum - refAvg) : 0;
  const effectiveJump = Math.max(jumpScore, overallJump);
  S.lastJump = effectiveJump;
  if (S.mode === 'idle') S.lumFloor = S.lumFloor * 0.92 + effectiveJump * 0.08;
  if ($('fl')) $('fl').style.width = Math.min(100, effectiveJump / 80 * 100) + '%';

  const ft = frameTime || performance.now();
  if (S.autoActive && S.mode === 'zcal') zcalStep(ft, avgLum, effectiveJump);
  else if (S.autoActive && S.mode === 'running' && effectiveJump >= thr().f) {
    appLog('Raw flash detected (effectiveJump=' + effectiveJump.toFixed(1) + ' >= thr=' + thr().f + ')', 'RAW_FLASH');
    finish(ft);
  }

  if (!S.baseGrid) {
    S.baseGrid = cur;
    S.baseAvgLum = avgLum;
  } else if (S.mode === 'armed' || S.mode === 'idle' || S.mode === 'zcal' || S.mode === 'cooldown') {
    for (let i = 0; i < 12; i++) S.baseGrid[i] = S.baseGrid[i] * 0.82 + cur[i] * 0.18;
    S.baseAvgLum = S.baseAvgLum * 0.82 + avgLum * 0.18;
  }
  if (pc) {
    pc.fillStyle = 'rgb(' + ((sr / 12) | 0) + ',' + ((sg / 12) | 0) + ',' + ((sb / 12) | 0) + ')';
    pc.fillRect(0, 0, 88, 66);
  }
}

function loop() {
  const now = performance.now();
  if ($('sl')) $('sl').style.width = Math.min(100, S.audioPeakHold / 0.5 * 100) + '%';
  S.audioPeakHold *= 0.65;
  if (!S.rvfcOn) camStep(now);

  if (S.autoActive && S.mode === 'idle' && now - S.lastAdaptTs > 1500) {
    S.lastAdaptTs = now;
    if (now > S.manualMicUntil && $('sthr')) {
      const targetS = Math.min(0.45, Math.max(0.025, S.micFloor * 2.2 + 0.015));
      $('sthr').value = Math.min(97, Math.max(10, Math.round(101 - (targetS / 0.5) * 100)));
    }
    if (now > S.manualFlashUntil && $('fthr')) {
      const targetF = Math.min(72, Math.max(8, Math.round(S.lumFloor * 2.4 + 8)));
      $('fthr').value = Math.min(95, Math.max(10, Math.round(101 - targetF / 0.8)));
    }
  }
  updUI();

  if (S.autoActive) {
    if (S.mode === 'cooldown' && now >= S.cooldownUntil) setState('armed', 'Listening for sound…');
    else if (S.mode === 'running') {
      const elapsed = Math.max(0, (now - S.t0) - getOffset());
      if ($('time')) $('time').innerHTML = fmt(elapsed);
      if (now - S.t0 > TIMEOUT_MS) { if ($('time')) $('time').innerHTML = fmt(0); S.cooldownUntil = now + 150; appLog('Timeout (>1500ms) - no flash detected', 'TIMEOUT'); setState('cooldown', 'No flash (>1500 ms) — reset'); }
    }
  }
  requestAnimationFrame(loop);
}

function start(now) {
  S.t0 = now || performance.now();
  S.lockedGrid = S.baseGrid ? new Float32Array(S.baseGrid) : null;
  S.lockedAvgLum = S.baseAvgLum;
  setState('running', 'Sound! Waiting for flash…');
}

function finish(now) {
  const raw = (now || performance.now()) - S.t0;
  const dt = raw - getOffset();
  appLog('Flash detected! Raw: ' + raw.toFixed(1) + 'ms, dt: ' + dt.toFixed(1) + 'ms');
  if ($('time')) $('time').innerHTML = fmt(Math.max(0, dt));
  S.cooldownUntil = performance.now() + 1000;
  if (dt < -10) {
    setState('cooldown', 'Negative lag (' + dt.toFixed(1) + ' ms) — Offset too high? Recalibrate.');
    if ($('err')) { $('err').style.display = 'block'; $('err').textContent = 'Warning: Negative latency detected (' + dt.toFixed(1) + ' ms). Calibration offset is too high. Please recalibrate.'; }
  } else if (dt >= MIN_VALID_MS && dt <= MAX_VALID_MS) {
    const accepted = Math.max(0, dt);
    setState('done', 'Hit: ' + accepted.toFixed(1) + ' ms (raw ' + raw.toFixed(0) + ')');
    try { navigator.vibrate && navigator.vibrate(60); } catch (e) {}
    S.results.push(accepted); renderHist();
  } else { setState('cooldown', 'Ignored (' + dt.toFixed(1) + ' ms)'); }
  S.mode = 'cooldown';
}

on('autoBtn', 'click', arm);
on('reset', 'click', () => {
  S.results = []; S.baseGrid = null; S.lockedGrid = null; S.baseAvgLum = null; S.lockedAvgLum = null; renderHist(); if ($('time')) $('time').innerHTML = fmt(0);
  setState(S.autoActive ? 'armed' : 'idle', S.autoActive ? 'Counter reset — listening…' : 'Ready');
});
setState('idle', 'Ready');
updUI();
