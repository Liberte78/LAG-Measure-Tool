const Z = {
  audioEvents: [], candT: 0, candDir: 0, stableLum: null, pendingEdge: null,
  samples: [], armAfter: 0, prevOffset: 0, cooldownUntil: 0
};

function findConsistentTriple(arr) {
  if (arr.length < 3) return null;
  const s = arr.slice().sort((a, b) => a - b);
  for (let i = 0; i <= s.length - 3; i++) {
    if (s[i + 2] - s[i] <= 45) return (s[i] + s[i + 1] + s[i + 2]) / 3;
  }
  return null;
}

async function beginZeroCal() {
  Z.prevOffset = getOffset();
  appLog('Zero-Lag Calibration initiated', 'CAL');
  if ($('zPrompt')) $('zPrompt').style.display = 'none';
  if ($('zcalInitSection')) $('zcalInitSection').style.display = 'block';
  if ($('zcalDoneSection')) $('zcalDoneSection').style.display = 'none';
  if (!S.autoActive) await arm();
  if (!S.autoActive) return;
  await requestWakeLock();
  Z.audioEvents = []; Z.candT = 0; Z.candDir = 0; Z.stableLum = null; Z.samples = []; Z.cooldownUntil = 0; Z.pendingEdge = null;
  S.cooldownUntil = 0;
  Z.armAfter = performance.now() + 300;
  if ($('time')) $('time').innerHTML = fmt(0);
  if ($('zcalNote')) $('zcalNote').textContent = 'Flash or toggle light ON/OFF near mic/camera (3 consistent trials required).';
  setState('zcal', 'ZERO-CAL (0/3): Flash or toggle light…');
}

// Real clicks in the logs peak at 0.6-1.0; room noise sits at 0.17-0.25. Only loud sounds
// are kept as click candidates, otherwise a pending flash pairs with noise (negative samples).
const ZCAL_AUDIO_MIN = 0.3;
function zcalOnAudio(now, pk) {
  if (pk >= ZCAL_AUDIO_MIN && now >= Z.armAfter && now >= Z.cooldownUntil) {
    Z.audioEvents.push(now);
    appLog('Zero-cal audio event recorded at ' + now.toFixed(0), 'CAL_AUDIO');
    while (Z.audioEvents.length > 20 || (Z.audioEvents.length > 0 && now - Z.audioEvents[0] > 1500)) {
      Z.audioEvents.shift();
    }
    // A light edge seen before its click was recorded waits here; the click pairs with it now.
    if (Z.pendingEdge !== null && Math.abs(now - Z.pendingEdge) <= ZCAL_PAIR_MS) {
      const e = Z.pendingEdge;
      Z.pendingEdge = null;
      Z.cooldownUntil = e + 1000;
      commitZeroSample(e, now);
    }
  }
}

function commitZeroSample(edgeT, audioT) {
  const diff = edgeT - audioT;
  appLog('Zero-cal sample paired: diff=' + diff.toFixed(1) + 'ms (samples: ' + (Z.samples.length + 1) + ')', 'CAL_COMMIT');
  Z.audioEvents = []; Z.candT = 0; Z.pendingEdge = null;
  if (Math.abs(diff) <= ZCAL_PAIR_MS) {
    Z.samples.push(Math.abs(diff));
    if ($('time')) $('time').innerHTML = fmt(Math.abs(diff));
    try { navigator.vibrate && navigator.vibrate(50); } catch (e) {}
    const cand = findConsistentTriple(Z.samples);
    if (cand !== null) {
      const signedCand = diff < 0 ? -cand : cand;
      setOffset(signedCand);
      const warn = Math.abs(signedCand) > 180 ? ' ⚠️ High (>180 ms camera pipeline delay)' : '';
      if ($('zPromptTxt')) $('zPromptTxt').textContent = 'Proposed offset: ' + (signedCand > 0 ? '+' : '') + signedCand.toFixed(1) + ' ms.' + warn;
      if ($('zPrompt')) $('zPrompt').style.display = 'block';
      setState('zhold', 'Proposed offset: ' + (signedCand > 0 ? '+' : '') + signedCand.toFixed(1) + ' ms');
    } else {
      setState('zcal', 'ZERO-CAL (' + Z.samples.length + '): +' + Math.abs(diff).toFixed(1) + ' ms — flash/toggle again…');
    }
  } else {
    setState('zcal', 'ZERO-CAL: Unpaired (>450 ms) — flash/toggle again…');
  }
}

function zcalStep(ft, avgLum, jumpScore) {
  if (Z.stableLum === null || ft < Z.armAfter || ft < Z.cooldownUntil) {
    if (Z.stableLum === null) Z.stableLum = avgLum;
    else Z.stableLum = Z.stableLum * 0.92 + avgLum * 0.08;
    return;
  }
  const flashThr = Math.max(8, thr().f * 0.8);
  const delta = avgLum - Z.stableLum;
  Z.stableLum = Z.stableLum * 0.92 + avgLum * 0.08;

  // Calibration needs a clear light change. In the v1.17 log, weak edges (jumpScore 10-55 from
  // noise or auto-exposure changes) were paired with ambient sounds and gave 290-410 ms samples,
  // while real lighter flashes measured 130-250.
  const calThr = Math.max(flashThr, 60);
  if (jumpScore >= calThr || delta >= calThr) {
    const edgeTime = ft;
    if (Z.candT && edgeTime - Z.candT < 400) return;
    Z.candT = edgeTime;
    appLog('Zero-cal flash edge detected (jumpScore=' + jumpScore.toFixed(1) + ', delta=' + delta.toFixed(1) + ')', 'RAW_FLASH_CAL');

    let bestAudioT = 0, bestDiff = 999999;
    for (const at of Z.audioEvents) {
      const diff = edgeTime - at;
      if (Math.abs(diff) <= ZCAL_PAIR_MS && Math.abs(diff) < Math.abs(bestDiff)) {
        bestDiff = diff;
        bestAudioT = at;
      }
    }
    if (bestAudioT > 0) {
      Z.cooldownUntil = ft + 1000;
      commitZeroSample(edgeTime, bestAudioT);
    } else {
      // Click not recorded yet: keep the edge and pair it when the sound arrives (within ±450 ms).
      Z.pendingEdge = edgeTime;
      appLog('Zero-cal edge waiting for click (±450 ms)', 'CAL_WAIT');
      setState('zcal', 'ZERO-CAL (' + Z.samples.length + '): Flash detected, waiting for click…');
    }
  }
}

function manualOffsetApplied() {
  const tc = $('testCard');
  if (tc) tc.classList.remove('locked');
  if ($('zcalInitSection')) $('zcalInitSection').style.display = 'none';
  if ($('zcalDoneSection')) $('zcalDoneSection').style.display = 'block';
  if ($('zcalNote')) $('zcalNote').textContent = 'Offset set (' + (getOffset() > 0 ? '+' : '') + getOffset().toFixed(1) + ' ms). Ready.';
}

on('calZero', 'click', () => { setOffset(0); manualOffsetApplied(); if ($('zPrompt')) $('zPrompt').style.display = 'none'; });
on('calOffset', 'input', () => {
  const el = $('calOffset');
  const val = el ? parseFloat(el.value) : 0;
  const clean = isNaN(val) ? 0 : val;
  const b = $('calBadge');
  if (b) {
    b.textContent = (clean > 0 ? '+' : '') + clean.toFixed(1) + ' ms';
    b.style.color = clean < 0 ? 'var(--bad)' : clean > 0 ? 'var(--ok)' : 'var(--ac2)';
  }
  manualOffsetApplied();
});
on('calOffset', 'change', () => {
  setOffset(getOffset());
  manualOffsetApplied();
});
on('calMinus', 'click', () => { setOffset(getOffset() - 1); manualOffsetApplied(); });
on('calPlus', 'click', () => { setOffset(getOffset() + 1); manualOffsetApplied(); });

on('zeroCalBtn', 'click', () => {
  if (S.mode === 'zcal' || S.mode === 'zhold') {
    Z.audioEvents = []; Z.candT = 0; Z.pendingEdge = null;
    if ($('zPrompt')) $('zPrompt').style.display = 'none';
    if ($('zcalNote')) $('zcalNote').textContent = 'Subtracted from measured lag. Flash/toggle light (3×).';
    setState('armed', 'Calibration cancelled'); return;
  }
  beginZeroCal();
});
on('zKeepBtn', 'click', () => {
  if ($('zPrompt')) $('zPrompt').style.display = 'none';
  if ($('zcalNote')) $('zcalNote').textContent = 'Offset saved (' + (getOffset() > 0 ? '+' : '') + getOffset().toFixed(1) + ' ms). Ready.';
  if ($('zcalInitSection')) $('zcalInitSection').style.display = 'none';
  if ($('zcalDoneSection')) $('zcalDoneSection').style.display = 'block';
  const tc = $('testCard');
  if (tc) tc.classList.remove('locked');
  setState('armed', 'Listening for sound…');
});
on('zRetryBtn', 'click', () => {
  setOffset(Z.prevOffset);
  const tc = $('testCard');
  if (tc) tc.classList.add('locked');
  if ($('zcalInitSection')) $('zcalInitSection').style.display = 'block';
  if ($('zcalDoneSection')) $('zcalDoneSection').style.display = 'none';
  beginZeroCal();
});
on('repeatCalBtn', 'click', () => {
  const tc = $('testCard');
  if (tc) tc.classList.add('locked');
  if ($('zcalInitSection')) $('zcalInitSection').style.display = 'block';
  if ($('zcalDoneSection')) $('zcalDoneSection').style.display = 'none';
  if ($('zcalNote')) $('zcalNote').textContent = 'Flash or toggle light ON/OFF near mic/camera (3 consistent trials required).';
  beginZeroCal();
});
