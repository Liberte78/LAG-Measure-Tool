const Z = {
  audioEvents: [], candT: 0, candDir: 0, stableLum: null,
  samples: [], armAfter: 0, prevOffset: 0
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
  if ($('zPrompt')) $('zPrompt').style.display = 'none';
  if ($('zcalInitSection')) $('zcalInitSection').style.display = 'block';
  if ($('zcalDoneSection')) $('zcalDoneSection').style.display = 'none';
  if (!S.autoActive) await arm();
  if (!S.autoActive) return;
  Z.audioEvents = []; Z.candT = 0; Z.candDir = 0; Z.stableLum = null; Z.samples = [];
  Z.armAfter = performance.now() + 600;
  if ($('time')) $('time').innerHTML = fmt(0);
  if ($('zcalNote')) $('zcalNote').textContent = 'Toggle light ON or OFF loudly and hold state for at least 1 s (3×).';
  setState('zcal', 'ZERO-CAL (0/3): Toggle light & hold 1 s…');
}

function zcalOnAudio(now) {
  if (now >= Z.armAfter) {
    Z.audioEvents.push(now);
    while (Z.audioEvents.length > 20 || (Z.audioEvents.length > 0 && now - Z.audioEvents[0] > 1500)) {
      Z.audioEvents.shift();
    }
  }
}

function commitZeroSample(edgeT, audioT) {
  const diff = Math.abs(edgeT - audioT);
  Z.audioEvents = []; Z.candT = 0; Z.candDir = 0;
  if (Math.abs(diff) <= ZCAL_PAIR_MS) {
    Z.samples.push(diff);
    if ($('time')) $('time').innerHTML = fmt(diff);
    try { navigator.vibrate && navigator.vibrate(50); } catch (e) {}
    const cand = findConsistentTriple(Z.samples);
    if (cand !== null) {
      setOffset(cand);
      const warn = Math.abs(cand) > 180 ? ' ⚠️ High (>180 ms camera pipeline delay)' : '';
      if ($('zPromptTxt')) $('zPromptTxt').textContent = 'Proposed offset: +' + cand.toFixed(1) + ' ms.' + warn;
      if ($('zPrompt')) $('zPrompt').style.display = 'block';
      setState('zhold', 'Proposed offset: +' + cand.toFixed(1) + ' ms');
    } else {
      setState('zcal', 'ZERO-CAL (' + Z.samples.length + '): +' + diff.toFixed(1) + ' ms — hold 1 s & toggle again…');
    }
  } else {
    setState('zcal', 'ZERO-CAL: Unpaired (>450 ms) — toggle & hold 1 s…');
  }
}

function zcalStep(ft, avgLum) {
  if (Z.stableLum === null || ft < Z.armAfter) {
    Z.stableLum = Z.stableLum === null ? avgLum : Z.stableLum * 0.6 + avgLum * 0.4;
    return;
  }
  const stepThr = Math.max(10, thr().f * 0.9);
  const delta = avgLum - Z.stableLum;
  if (!Z.candT) {
    if (delta >= stepThr) {
      Z.candT = ft; Z.candDir = 1;
      setState('zcal', 'ZERO-CAL: Light ON edge detected, holding 1 s…');
    } else {
      Z.stableLum = Z.stableLum * 0.92 + avgLum * 0.08;
    }
  } else {
    if (delta < stepThr * 0.5) {
      Z.candT = 0; Z.candDir = 0;
      setState('zcal', 'ZERO-CAL (' + Z.samples.length + '): Too short (<1 s) or dropped — ignored…');
    } else if (ft - Z.candT >= 1000) {
      const edgeTime = Z.candT;
      Z.stableLum = avgLum;
      let bestAudioT = 0, bestDiff = 999999;
      for (const at of Z.audioEvents) {
        const diff = edgeTime - at;
        if (Math.abs(diff) <= ZCAL_PAIR_MS && Math.abs(diff) < Math.abs(bestDiff)) {
          bestDiff = diff;
          bestAudioT = at;
        }
      }
      if (bestAudioT > 0) commitZeroSample(edgeTime, bestAudioT);
      else {
        Z.candT = 0; Z.candDir = 0; Z.audioEvents = [];
        setState('zcal', 'ZERO-CAL (' + Z.samples.length + '): Light held 1 s (no click paired in ±450ms) — toggle again…');
      }
    }
  }
}

on('calZero', 'click', () => { setOffset(0); Z.samples = []; if ($('zPrompt')) $('zPrompt').style.display = 'none'; });
on('zeroCalBtn', 'click', () => {
  if (S.mode === 'zcal' || S.mode === 'zhold') {
    Z.audioEvents = []; Z.candT = 0;
    if ($('zPrompt')) $('zPrompt').style.display = 'none';
    if ($('zcalNote')) $('zcalNote').textContent = 'Subtracted from measured lag. Toggle light ON/OFF and hold 1 s (3×).';
    setState('armed', 'Zero-Cal cancelled'); return;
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
  if ($('zcalNote')) $('zcalNote').textContent = 'Stand in a small room near a snappy light source (e.g. incandescent/halogen bulb). Toggle light ON loudly with ≥1 s intervals. 3 consistent rising-edge trials required.';
  beginZeroCal();
});
