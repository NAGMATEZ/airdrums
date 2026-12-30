import { aim, nearest, hitDetector } from './core.js';
const $ = id => document.getElementById(id);
const store = { get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} } };

// yaw: left/right degrees, pitch: up/down degrees
const DRUMS = {
  snare: ['Snare', -12, -30], hat: ['Hi-hat', -48, -15], tom1: ['High tom', -10, 0], tom2: ['Mid tom', 20, 0],
  floor: ['Floor tom', 45, -30], crash: ['Crash', -40, 30], ride: ['Ride', 45, 15], splash: ['Splash', 5, 35], cowbell: ['Cowbell', 70, 0]
};
const make = id => ({ id, yaw: DRUMS[id][1], pitch: DRUMS[id][2] });
const basic = () => ['snare', 'hat', 'tom1', 'tom2', 'floor', 'crash', 'ride'].map(make);
let kit = store.get('kit', basic()).filter(d => DRUMS[d.id]);
let ws, room, speaker = false, ac, out, noiseBuf, openHat = false, alpha = null, alpha0 = null, cur = null;

/* ---------- synth ---------- */
function audioInit() {
  if (!ac) {
    if (navigator.audioSession) navigator.audioSession.type = 'playback';
    ac = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive' });
    out = ac.createDynamicsCompressor(); out.connect(ac.destination);
    noiseBuf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  ac.resume();
}
function env(vol, dur) {
  const g = ac.createGain(), t = ac.currentTime;
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  g.connect(out); return g;
}
function tone(f0, f1, dur, vol, type = 'sine') {
  const o = ac.createOscillator(), t = ac.currentTime;
  o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur);
  o.connect(env(vol, dur)); o.start(); o.stop(t + dur);
}
function noise(freq, dur, vol, type = 'highpass') {
  const s = ac.createBufferSource(), f = ac.createBiquadFilter();
  s.buffer = noiseBuf; f.type = type; f.frequency.value = freq;
  s.connect(f); f.connect(env(vol, dur)); s.start(0, Math.random() * 0.4); s.stop(ac.currentTime + dur);
}
const SOUNDS = {
  kick: v => tone(150, 40, 0.35, v * 1.4),
  snare: v => { tone(220, 150, 0.12, v * 0.6, 'triangle'); noise(1500, 0.2, v * 0.8); },
  hat: (v, open) => noise(7500, open ? 0.45 : 0.06, v * 0.6),
  tom1: v => tone(260, 170, 0.3, v), tom2: v => tone(200, 125, 0.35, v), floor: v => tone(130, 75, 0.5, v * 1.2),
  crash: v => noise(4000, 1.4, v * 0.6),
  ride: v => { noise(8000, 0.7, v * 0.25); tone(3100, 3000, 0.6, v * 0.12, 'square'); },
  splash: v => noise(5500, 0.6, v * 0.5),
  cowbell: v => { tone(540, 540, 0.25, v * 0.3, 'square'); tone(800, 800, 0.25, v * 0.3, 'square'); }
};

/* ---------- network ---------- */
const send = m => ws?.readyState === 1 && ws.send(JSON.stringify(m));
function connect() {
  ws = new WebSocket(location.origin.replace('http', 'ws'));
  ws.onopen = () => send({ t: 'join', room });
  ws.onclose = () => { $('status').textContent = 'reconnecting…'; setTimeout(connect, 1000); };
  ws.onmessage = e => {
    const m = JSON.parse(e.data);
    if (m.t === 'peers') {
      $('status').textContent = `Room ${room} · ${m.n === 2 ? 'both phones connected ✅' : 'waiting for the other phone…'}`;
      if (m.n === 2 && speaker) { send({ t: 'speaker' }); send({ t: 'kit', kit }); }
    }
    if (m.t === 'full') { ws.onclose = null; $('status').textContent = 'Room is full. Reopen and pick another code.'; }
    if (m.t === 'hit' && speaker) SOUNDS[m.id]?.(m.v, m.open);
    if (m.t === 'speaker') setSpeaker(false);
    if (m.t === 'kit') { kit = m.kit.filter(d => DRUMS[d.id]); store.set('kit', kit); draw(); }
  };
}
function setSpeaker(on) { speaker = on; $('speaker').classList.toggle('on', on); }
function hit(id, v) {
  const open = id === 'hat' && openHat;
  if (speaker) SOUNDS[id](v, open); else send({ t: 'hit', id, v, open });
  navigator.vibrate?.(15);
  const el = document.querySelector(`[data-id="${id}"] circle`);
  if (el) { el.setAttribute('fill', '#e8590c'); setTimeout(() => el.setAttribute('fill', '#2f3645'), 100); }
}

/* ---------- motion ---------- */
const detect = hitDetector(() => +$('sens').value);
function onOrient(e) {
  if (e.alpha == null) return;
  alpha = e.alpha; alpha0 ??= alpha;
  cur = aim(alpha, e.beta, alpha0);
  const v = detect(cur.pitch, performance.now());
  if (v && $('editor').hidden) { const d = nearest(kit, cur); if (d) hit(d.id, v); }
  const c = $('cursor');
  if (c) { c.setAttribute('cx', Math.max(-95, Math.min(95, cur.yaw))); c.setAttribute('cy', Math.max(-70, Math.min(70, -cur.pitch * 1.3))); }
}

/* ---------- UI ---------- */
function draw() {
  $('map').innerHTML = kit.map(d => `<g data-id="${d.id}" transform="translate(${Math.max(-85, Math.min(85, +d.yaw))} ${Math.max(-60, Math.min(60, -d.pitch * 1.3))})"><circle r="14" fill="#2f3645"/><text text-anchor="middle" y="3" font-size="7" fill="#eef">${DRUMS[d.id][0]}</text></g>`).join('') + '<circle id="cursor" r="4" fill="#4dd4ac"/>';
}
const changed = () => { store.set('kit', kit); draw(); send({ t: 'kit', kit }); };

async function join(asSpeaker) {
  const code = $('room').value.trim();
  if (!/^\d{4}$/.test(code)) return ($('err').textContent = 'Enter 4 digits.');
  audioInit();
  try {
    for (const E of [window.DeviceOrientationEvent, window.DeviceMotionEvent])
      if (E?.requestPermission && (await E.requestPermission()) !== 'granted') throw 0;
  } catch { return ($('err').textContent = 'Motion access was denied. Allow it and try again.'); }
  addEventListener('deviceorientation', onOrient);
  navigator.wakeLock?.request('screen').catch(() => {});
  room = code; store.set('room', code); setSpeaker(asSpeaker);
  $('lobby').hidden = true; $('play').hidden = false;
  draw(); connect();
}
$('room').value = store.get('room', '');
$('asSpeaker').onclick = () => join(true);
$('asStick').onclick = () => join(false);
$('center').onclick = () => (alpha0 = alpha);
$('speaker').onclick = () => { audioInit(); setSpeaker(true); send({ t: 'speaker' }); };
$('pedal').onpointerdown = () => hit('kick', 0.9);
$('openHat').onpointerdown = () => (openHat = true);
for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) $('openHat').addEventListener(ev, () => (openHat = false));
$('map').onpointerdown = e => { const g = e.target.closest('g'); if (g) { audioInit(); hit(g.dataset.id, 0.8); } };
$('edit').onclick = () => { $('editor').hidden = !$('editor').hidden; $('edit').classList.toggle('on', !$('editor').hidden); };
$('pick').innerHTML = Object.entries(DRUMS).map(([id, d]) => `<option value="${id}">${d[0]}</option>`).join('');
$('place').onclick = () => {
  if (!cur) return;
  const id = $('pick').value;
  kit = [...kit.filter(d => d.id !== id), { id, yaw: Math.round(cur.yaw), pitch: Math.round(cur.pitch) }];
  changed();
};
$('remove').onclick = () => { kit = kit.filter(d => d.id !== $('pick').value); changed(); };
$('reset').onclick = () => { kit = basic(); changed(); };
$('sens').value = store.get('sens', 180);
$('sens').onchange = () => store.set('sens', +$('sens').value);
document.addEventListener('visibilitychange', () => { if (!document.hidden && room) { ac?.resume(); navigator.wakeLock?.request('screen').catch(() => {}); } });
navigator.serviceWorker?.register('/sw.js');
