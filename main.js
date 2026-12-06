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
  S.baseGrid = null; S.lockedGrid = null; S.baseGridInit = false;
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
          const slow = S.measuredFps < 45;
          $('fpsInfo').textContent = '~' + Math.round(S.measuredFps) + ' fps (' + (1000 / S.measuredFps).toFixed(1) + ' ms/f)' + memStr
            + (slow ? ' ⚠ low FPS: timing resolution ±' + (1000 / S.measuredFps / 2).toFixed(0) + ' ms — use more light' : '');
          $('fpsInfo').style.color = slow ? 'var(--bad)' : '';
          if (slow && !S.lowFpsLogged) { S.lowFpsLogged = true; appLog('Low camera FPS (~' + Math.round(S.measuredFps) + ') — timing resolution degraded', 'FPS_WARN'); }
          if (!slow && S.measuredFps > 52) S.lowFpsLogged = false;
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
  const nowWall = performance.now();
  if (frameTime && nowWall - frameTime > 250) return;
  const vw = video.videoWidth || 320, vh = video.videoHeight || 240;
  c2.drawImage(video, vw * 0.25, vh * 0.25, vw * 0.5, vh * 0.5, 0, 0, 4, 3);
  const d = c2.getImageData(0, 0, 4, 3).data;
  const ref = (S.mode === 'running' && S.lockedGrid) ? S.lockedGrid : S.baseGrid;
  const refAvg = (S.mode === 'running' && S.lockedAvgLum != null) ? S.lockedAvgLum : S.baseAvgLum;
  let j1 = 0, j2 = 0, j3 = 0, sr = 0, sg = 0, sb = 0, sumLum = 0;
  const cur = S.curGrid || (S.curGrid = new Float32Array(12));
  if (!S.baseGrid) S.baseGrid = new Float32Array(12);

  for (let i = 0; i < 12; i++) {
    const p = i * 4, r = d[p], g = d[p + 1], b = d[p + 2];
    sr += r; sg += g; sb += b;
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    cur[i] = lum; sumLum += lum;
    if (ref && S.baseGridInit) {
      const j = (S.mode === 'running') ? Math.max(0, lum - ref[i]) : Math.abs(lum - ref[i]);
      if (j > j1) { j3 = j2; j2 = j1; j1 = j; }
      else if (j > j2) { j3 = j2; j2 = j; }
      else if (j > j3) { j3 = j; }
    }
  }
  const avgLum = sumLum / 12;
  const jumpScore = (ref && S.baseGridInit) ? (j1 + j2) / 2 : 0;
  const overallJump = (refAvg != null && S.baseGridInit) ? Math.max(0, avgLum - refAvg) : 0;
  const effectiveJump = Math.max(jumpScore, overallJump);
  S.lastJump = effectiveJump;
  const flashThreshold = thr().f;
  const flashingNow = (effectiveJump >= Math.max(8, flashThreshold * 0.65)) ||
    (S.baseAvgLum != null && (avgLum - S.baseAvgLum) >= Math.max(8, flashThreshold * 0.65));
  // Remember when the current flash began; the sound guard only blocks sounds that arrive
  // well after a flash started (release clicks), not the click that caused it.
  if (flashingNow && !S.isScreenFlashing) S.flashStartTs = frameTime || performance.now();
  S.isScreenFlashing = flashingNow;

  if (S.mode === 'idle') S.lumFloor = S.lumFloor * 0.92 + effectiveJump * 0.08;
  if ($('fl')) $('fl').style.width = Math.min(100, effectiveJump / 80 * 100) + '%';

  const ft = frameTime || performance.now();
  if (S.autoActive && S.mode === 'zcal') zcalStep(ft, avgLum, effectiveJump);
  else if (S.autoActive && S.mode === 'running' && effectiveJump >= flashThreshold) {
    appLog('Flash edge detected (effectiveJump=' + effectiveJump.toFixed(1) + ' >= thr=' + flashThreshold + ')', 'RAW_FLASH');
    finish(ft);
  }

  if (!S.baseGridInit) {
    S.baseGrid.set(cur);
    S.baseAvgLum = avgLum;
    S.baseGridInit = true;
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
      const targetS = Math.min(0.40, Math.max(0.16, S.micFloor * 3.5 + 0.10));
      $('sthr').value = Math.min(85, Math.max(10, Math.round(101 - (targetS / 0.5) * 100)));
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
      if (now - S.t0 > TIMEOUT_MS) {
        if ($('time')) $('time').innerHTML = fmt(0);
        S.cooldownUntil = now + 400;
        appLog('Timeout (>1500ms) - no flash detected', 'TIMEOUT');
        setState('cooldown', 'No flash (>1500 ms) — reset');
      }
    }
  }
  requestAnimationFrame(loop);
}

function start(now) {
  S.t0 = now || performance.now();
  S.lockedGrid = (S.baseGrid && S.baseGridInit) ? new Float32Array(S.baseGrid) : null;
  S.lockedAvgLum = S.baseAvgLum;
  setState('running', 'Sound! Waiting for flash…');
}

function finish(now) {
  const raw = (now || performance.now()) - S.t0;
  const dt = raw - getOffset();
  appLog('Flash detected! Raw: ' + raw.toFixed(1) + 'ms, dt: ' + dt.toFixed(1) + 'ms', 'FLASH_HIT');
  if ($('time')) $('time').innerHTML = fmt(Math.max(0, dt));
  S.cooldownUntil = performance.now() + 1000;
  if (dt < 0) {
    setState('cooldown', 'Negative lag (' + dt.toFixed(1) + ' ms) — Offset too high?');
    appLog('Rejected: Negative latency (' + dt.toFixed(1) + ' ms)', 'REJECT_NEG');
    if ($('err')) { 
      $('err').style.display = 'block'; 
      $('err').innerHTML = 'Warning: Negative lag (' + dt.toFixed(1) + ' ms). Offset (' + getOffset().toFixed(1) + 'ms) is too high! <a href="#" id="quickResetOffset" style="color:#2ecc71;font-weight:700;text-decoration:underline">Click here to reset offset to 0 ms</a>';
    }
  } else if (dt < MIN_VALID_MS) {
    setState('cooldown', 'Ignored (' + dt.toFixed(1) + ' ms < ' + MIN_VALID_MS + ' ms — too fast)');
    appLog('Rejected: Latency ' + dt.toFixed(1) + ' ms is below physical minimum (' + MIN_VALID_MS + ' ms)', 'REJECT_FAST');
  } else if (dt <= MAX_VALID_MS) {
    setState('done', 'Hit: ' + dt.toFixed(1) + ' ms (raw ' + raw.toFixed(0) + ')');
    try { navigator.vibrate && navigator.vibrate(60); } catch (e) {}
    S.results.push(dt);
    saveStorage();
    renderHist();
  } else {
    setState('cooldown', 'Ignored (' + dt.toFixed(1) + ' ms > ' + MAX_VALID_MS + ' ms)');
    appLog('Rejected: Latency ' + dt.toFixed(1) + ' ms exceeds max limit', 'REJECT_SLOW');
  }
  S.mode = 'cooldown';
}

on('autoBtn', 'click', arm);
on('reset', 'click', () => {
  S.results = []; S.baseGrid = null; S.lockedGrid = null; S.baseGridInit = false; S.baseAvgLum = null; S.lockedAvgLum = null;
  saveStorage();
  renderHist(); if ($('time')) $('time').innerHTML = fmt(0);
  setState(S.autoActive ? 'armed' : 'idle', S.autoActive ? 'Counter reset — listening…' : 'Ready');
});
document.addEventListener('click', e => {
  if (e.target && e.target.id === 'quickResetOffset') {
    e.preventDefault();
    setOffset(0);
    appLog('Offset reset to 0.0 ms via negative-lag warning click', 'CAL');
    if ($('err')) $('err').style.display = 'none';
    setState('idle', 'Offset reset to 0.0 ms. Ready.');
  }
});
setState('idle', 'Ready');
updUI();
