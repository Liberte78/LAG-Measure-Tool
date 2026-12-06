window.onerror = (m, u, l) => {
  const e = document.getElementById('err');
  if (e) { e.style.display = 'block'; e.textContent = 'JS Error (line ' + l + '): ' + m; }
};
const $ = id => document.getElementById(id);
const on = (id, ev, fn) => { const el = $(id); if (el) el.addEventListener(ev, fn); };
const MIN_VALID_MS = 10, MAX_VALID_MS = 1000, TIMEOUT_MS = 1500, ZCAL_PAIR_MS = 450;

let savedLog = [];
let savedResults = [];
try {
  const l = localStorage.getItem('lag_eventLog');
  if (l) savedLog = JSON.parse(l);
  const r = localStorage.getItem('lag_results');
  if (r) savedResults = JSON.parse(r);
} catch (e) {}

let saveTimer = null;
function flushStorage() {
  saveTimer = null;
  try {
    localStorage.setItem('lag_eventLog', JSON.stringify(S.eventLog));
    localStorage.setItem('lag_results', JSON.stringify(S.results));
  } catch (e) {}
}
// Debounced: appLog runs on every audio/flash event. Stringifying up to 1500 entries and
// writing localStorage synchronously on each call blocks the main thread and delays camera frames.
function saveStorage() {
  if (!saveTimer) saveTimer = setTimeout(flushStorage, 1000);
}
window.addEventListener('pagehide', () => { if (saveTimer) { clearTimeout(saveTimer); flushStorage(); } });

if (navigator.getBattery) {
  navigator.getBattery().then(bat => { S.battery = bat; }).catch(() => {});
}

function appLog(msg, phase = 'SYS') {
  const elapsedSec = S.sessionStart ? ((performance.now() - S.sessionStart) / 1000).toFixed(2) : '0.00';
  const timeStr = new Date().toISOString().slice(11, 23);
  const entry = `[${timeStr} | +${elapsedSec}s | ${phase}] ${msg}`;
  if (!S.eventLog) S.eventLog = [];
  S.eventLog.push(entry);
  if (S.eventLog.length > 1500) {
    S.eventLog = S.eventLog.slice(-1200);
  }
  saveStorage();
  const e = $('err');
  if (e && S.lastErr) {
    e.style.display = 'block';
    e.textContent = entry;
  }
}

const S = {
  ctx: null, procNode: null, vtrack: null, camOk: false, autoActive: false,
  mode: 'idle', t0: 0, cooldownUntil: 0, baseGrid: null, lockedGrid: null,
  results: savedResults, loopOn: false, lastErr: '', rvfcOn: false, expCaps: null,
  lock60: true, lastFrameTs: 0, measuredFps: 0, audioPeakHold: 0, lastJump: 0,
  micFloor: 0.02, lumFloor: 4, lastAdaptTs: 0, manualMicUntil: 0, manualFlashUntil: 0,
  wakeLock: null, curGrid: null, baseGridInit: false, isScreenFlashing: false,
  prevAudioPk: 0, sessionStart: performance.now(), eventLog: savedLog, battery: null
};

async function requestWakeLock() {
  if ('wakeLock' in navigator && !S.wakeLock) {
    try {
      S.wakeLock = await navigator.wakeLock.request('screen');
      S.wakeLock.addEventListener('release', () => { S.wakeLock = null; });
    } catch (e) {}
  }
}
async function releaseWakeLock() {
  if (S.wakeLock) {
    try { await S.wakeLock.release(); } catch (e) {}
    S.wakeLock = null;
  }
}

document.addEventListener('visibilitychange', async () => {
  if (S.wakeLock !== null && document.visibilityState === 'visible') {
    await requestWakeLock();
  }
});

function exportFullLog() {
  const n = S.results.length;
  const sorted = n ? S.results.slice().sort((a, b) => a - b) : [];
  const minVal = n ? sorted[0].toFixed(1) : '—';
  const top5Val = n ? (sorted.slice(0, Math.max(1, Math.ceil(n * 0.05))).reduce((a, b) => a + b, 0) / Math.max(1, Math.ceil(n * 0.05))).toFixed(1) : '—';
  const cut = n >= 5 ? Math.max(1, Math.floor(n * 0.01)) : 0;
  const trimmed = cut > 0 ? sorted.slice(cut, n - cut) : sorted;
  const trimVal = trimmed.length ? (trimmed.reduce((a, b) => a + b, 0) / trimmed.length).toFixed(1) : '—';

  const offset = getOffset();
  const fps = S.measuredFps ? S.measuredFps.toFixed(1) + ' fps' : 'N/A';
  const micF = Math.round(S.micFloor / 0.5 * 100) + '%';
  const lumF = Math.round(S.lumFloor / 80 * 100) + '%';
  const uptimeSec = ((performance.now() - S.sessionStart) / 1000).toFixed(1);
  const batInfo = S.battery ? `${Math.round(S.battery.level * 100)}% (${S.battery.charging ? 'Charging' : 'Discharging'})` : 'N/A';

  const text = `==================================================
LAG MEASURE TOOL - COMPREHENSIVE DIAGNOSTIC LOG (v1.18)
Exported at: ${new Date().toLocaleString()}
==================================================
[SYSTEM STATE & METADATA]
- Calibration Offset: ${offset > 0 ? '+' : ''}${offset.toFixed(1)} ms
- Camera FPS: ${fps}
- Session Uptime: ${uptimeSec} s
- Battery Level/State: ${batInfo}
- JS Heap Memory: ${performance.memory ? (performance.memory.usedJSHeapSize / 1048576).toFixed(1) + ' MB' : 'N/A'}
- Mic Floor: ${micF}
- Flash Floor: ${lumF}
- Total Measurements: ${n}
- Fastest (Min): ${minVal} ms
- Top 5% Avg: ${top5Val} ms
- Trimmed Avg: ${trimVal} ms
- Raw History: ${n ? S.results.map((r, i) => `#${i+1}: ${r.toFixed(1)}ms`).join(', ') : 'None'}

[CHRONOLOGICAL EVENT TIMELINE (Phases & Raw Events)]
${S.eventLog && S.eventLog.length ? S.eventLog.join('\n') : '(No events logged yet)'}
==================================================`;

  const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'resultlag.txt';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);

  appLog('Exported full diagnostic log (resultlag.txt)', 'EXPORT');
  const btn = $('copyBtn');
  if (btn) {
    const orig = btn.textContent;
    btn.textContent = 'Saved resultlag.txt!';
    setTimeout(() => { btn.textContent = orig; }, 2000);
  }
}
on('copyBtn', 'click', exportFullLog);

function generateShareCard() {
  const n = S.results.length;
  if (!n) {
    alert('No measurements to generate card.');
    return;
  }
  const sorted = S.results.slice().sort((a, b) => a - b);
  const minVal = sorted[0].toFixed(1);
  const k5 = Math.max(1, Math.ceil(n * 0.05));
  const top5Val = (sorted.slice(0, k5).reduce((a, b) => a + b, 0) / k5).toFixed(1);
  const cut = n >= 5 ? Math.max(1, Math.floor(n * 0.01)) : 0;
  const trimmed = cut > 0 ? sorted.slice(cut, n - cut) : sorted;
  const trimVal = (trimmed.reduce((a, b) => a + b, 0) / trimmed.length).toFixed(1);

  const canvas = $('shareCanvas');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  
  const grad = ctx.createLinearGradient(0, 0, 800, 420);
  grad.addColorStop(0, '#120d18');
  grad.addColorStop(1, '#1b1424');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 800, 420);

  ctx.strokeStyle = '#e6397a';
  ctx.lineWidth = 4;
  ctx.strokeRect(10, 10, 780, 400);

  ctx.fillStyle = '#f5eef8';
  ctx.font = 'bold 28px system-ui, -apple-system, sans-serif';
  ctx.fillText('LAG Measure Tool v1.18', 40, 65);

  ctx.fillStyle = '#00e5ff';
  ctx.font = '16px system-ui, -apple-system, sans-serif';
  ctx.fillText('Input Latency Test Results', 40, 92);

  const drawBox = (x, y, w, h, label, val, color) => {
    ctx.fillStyle = 'rgba(255,255,255,0.04)';
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = '#312440';
    ctx.lineWidth = 2;
    ctx.strokeRect(x, y, w, h);

    ctx.fillStyle = '#9e8fb0';
    ctx.font = '14px system-ui, -apple-system, sans-serif';
    ctx.fillText(label, x + 20, y + 32);

    ctx.fillStyle = color;
    ctx.font = 'bold 36px system-ui, -apple-system, sans-serif';
    ctx.fillText(val, x + 20, y + 80);
  };

  drawBox(40, 130, 224, 110, 'Fastest (Min)', minVal + ' ms', '#00e5ff');
  drawBox(288, 130, 224, 110, 'Top 5% Avg', top5Val + ' ms', '#2ee59d');
  drawBox(536, 130, 224, 110, 'Trimmed Avg', trimVal + ' ms', '#ff4f8b');

  ctx.fillStyle = '#9e8fb0';
  ctx.font = '14px system-ui, -apple-system, sans-serif';
  ctx.fillText(`Total Trials: ${n} · Date: ${new Date().toLocaleDateString()}`, 40, 290);
  ctx.fillText('github.com/liberte78/LAG-Measure-Tool', 40, 320);

  const modal = $('cardModal');
  if (modal) modal.style.display = 'flex';
}
on('cardBtn', 'click', generateShareCard);
on('closeCardBtn', 'click', () => { const m = $('cardModal'); if (m) m.style.display = 'none'; });
on('downloadCardBtn', 'click', () => {
  const canvas = $('shareCanvas');
  if (!canvas) return;
  const link = document.createElement('a');
  link.download = 'lag-measure-results.png';
  link.href = canvas.toDataURL('image/png');
  link.click();
});

function getOffset() {
  const el = $('calOffset'), v = el ? parseFloat(el.value) : 0;
  return isNaN(v) ? 0 : v;
}
function setOffset(v) {
  const clean = Math.round(v * 10) / 10;
  if ($('calOffset')) $('calOffset').value = clean;
  appLog('Calibration offset set to ' + clean + ' ms', 'CAL');
  const b = $('calBadge');
  if (b) {
    b.textContent = (clean > 0 ? '+' : '') + clean.toFixed(1) + ' ms';
    b.style.color = clean < 0 ? 'var(--bad)' : clean > 0 ? 'var(--ok)' : 'var(--ac2)';
  }
  const pill = $('pillOffset');
  if (pill) pill.textContent = (clean > 0 ? '+' : '') + clean.toFixed(1);
}
on('offsetPill', 'click', () => {
  setOffset(0);
  appLog('Offset reset to 0.0 ms via testCard pill', 'CAL');
});
on('calOffset', 'input', () => {
  const el = $('calOffset');
  const val = el ? parseFloat(el.value) : 0;
  const clean = isNaN(val) ? 0 : val;
  const b = $('calBadge');
  if (b) {
    b.textContent = (clean > 0 ? '+' : '') + clean.toFixed(1) + ' ms';
    b.style.color = clean < 0 ? 'var(--bad)' : clean > 0 ? 'var(--ok)' : 'var(--ac2)';
  }
  const pill = $('pillOffset');
  if (pill) pill.textContent = (clean > 0 ? '+' : '') + clean.toFixed(1);
});
on('calOffset', 'change', () => setOffset(getOffset()));
on('calMinus', 'click', () => setOffset(getOffset() - 1));
on('calPlus', 'click', () => setOffset(getOffset() + 1));

function setState(m, txt) {
  S.mode = m;
  appLog('State -> ' + m + ' (' + txt + ')', 'STATE');
  const s = $('state');
  if (s) {
    s.textContent = txt;
    s.className = m === 'running' ? 'run' : m === 'done' ? 'done' : (m === 'zcal' || m === 'zhold') ? 'cal' : '';
  }
  const b = $('zeroCalBtn'), c = $('zcalCard'), act = (m === 'zcal' || m === 'zhold');
  if (b) { b.classList.toggle('active60', act); b.classList.toggle('on', !act); b.textContent = act ? 'Cancel calibration' : 'Calibration start'; }
  if (c) c.classList.toggle('cal-on', act);
}
function fmt(ms) { return (ms / 1000).toFixed(3) + '<small> s</small>'; }

function thr() {
  const sSens = $('sthr') ? +$('sthr').value : 80, fSens = $('fthr') ? +$('fthr').value : 78;
  return { s: ((101 - sSens) / 100) * 0.5, f: Math.max(2, Math.round((101 - fSens) * 0.8)), sSens, fSens };
}
let lastUpdUiTs = 0;
function updUI() {
  const now = performance.now();
  if (now - lastUpdUiTs < 200) return;
  lastUpdUiTs = now;
  const t = thr();
  if ($('st')) $('st').style.left = (t.s / 0.5 * 100) + '%';
  if ($('ft')) $('ft').style.left = Math.min(100, t.f / 80 * 100) + '%';
  if ($('sb')) $('sb').style.width = Math.min(100, S.micFloor / 0.5 * 100) + '%';
  if ($('fb')) $('fb').style.width = Math.min(100, S.lumFloor / 80 * 100) + '%';
  if ($('sv')) $('sv').textContent = t.sSens + '%';
  if ($('fv')) $('fv').textContent = t.fSens + '%';
  if ($('sbg')) $('sbg').textContent = 'Floor: ' + Math.round(S.micFloor / 0.5 * 100) + '%';
  if ($('fbg')) $('fbg').textContent = 'Floor: ' + Math.round(S.lumFloor / 80 * 100) + '%';
}
on('sthr', 'input', () => { S.manualMicUntil = performance.now() + 8000; updUI(); });
on('fthr', 'input', () => { S.manualFlashUntil = performance.now() + 8000; updUI(); });

function renderHist() {
  const n = S.results.length;
  if ($('empty')) $('empty').style.display = n ? 'none' : 'block';
  if (!n) {
    if ($('lastPill')) $('lastPill').textContent = 'Last: —';
    if ($('minRes')) $('minRes').textContent = '—';
    if ($('top5Res')) $('top5Res').textContent = '—';
    if ($('trimRes')) $('trimRes').textContent = '—';
    if ($('top5Label')) $('top5Label').textContent = 'Top 5% Avg';
    if ($('trimLabel')) $('trimLabel').textContent = 'Trimmed 1%';
    if ($('hist')) $('hist').innerHTML = '';
    return;
  }
  const sorted = S.results.slice().sort((a, b) => a - b);
  if ($('lastPill')) $('lastPill').textContent = 'Last: ' + S.results[n - 1].toFixed(1) + ' ms';
  if ($('minRes')) $('minRes').textContent = sorted[0].toFixed(1) + ' ms';
  const k5 = Math.max(1, Math.ceil(n * 0.05));
  if ($('top5Label')) $('top5Label').textContent = 'Top 5% (' + k5 + ')';
  if ($('top5Res')) $('top5Res').textContent = (sorted.slice(0, k5).reduce((a, b) => a + b, 0) / k5).toFixed(1) + ' ms';
  const cut = n >= 5 ? Math.max(1, Math.floor(n * 0.01)) : 0;
  const trimmed = cut > 0 ? sorted.slice(cut, n - cut) : sorted;
  if ($('trimLabel')) $('trimLabel').textContent = cut > 0 ? 'Trimmed (-' + (cut * 2) + ')' : 'Trimmed 1%';
  if ($('trimRes')) $('trimRes').textContent = (trimmed.reduce((a, b) => a + b, 0) / trimmed.length).toFixed(1) + ' ms';
  const cutoff5 = sorted[k5 - 1];
  if ($('hist')) $('hist').innerHTML = S.results.slice().reverse().map((r, i) => '<li>#' + (n - i) + ': ' + r.toFixed(1) + ' ms' + (r <= cutoff5 ? ' ★' : '') + '</li>').join('');
}
