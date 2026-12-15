'use strict';
// ============================================================
//  VINNNI — interface, gravador (fita) e arquivos
// ============================================================
const $ = s => document.querySelector(s);
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const COLORS = ['#3d5a9e', '#b5865f', '#8f8f8f', '#e4572e'];
const QUANTS = [['Livre', 0], ['1/4', 1], ['1/8', 0.5], ['1/16', 0.25], ['1/8 tercina', 1 / 3]];
const BARS = [1, 2, 4, 8, 12, 16, 32];
const INSTR = PRESETS.map(p => p.nome).concat('Bateria');
const DRUM_IDX = INSTR.length - 1;
const WHITE = [0, 2, 4, 5, 7, 9, 11];
const BLACK_AFTER = { 1: 0, 3: 1, 6: 3, 8: 4, 10: 5 }; // semitom preto -> índice da tecla branca à esquerda
const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const MODES = { som: 'SOM', fx: 'EFEITOS', fita: 'FITA', mix: 'MIXER', harm: 'HARMONIA', musica: 'MÚSICAS' };
// celular/tablet: sem teclado físico, as teclas mostram o nome das notas
const TOUCH = matchMedia('(hover: none) and (pointer: coarse)').matches;
// celular em pé: o aparelho é desenhado girado 90° (ver style.css), então os gestos também giram
const ROTATED = () => matchMedia('(orientation: portrait) and (max-width: 760px)').matches;
const DEFAULT_CODES = [
  'KeyZ', 'KeyS', 'KeyX', 'KeyD', 'KeyC', 'KeyV', 'KeyG', 'KeyB', 'KeyH', 'KeyN', 'KeyJ', 'KeyM',
  'KeyQ', 'Digit2', 'KeyW', 'Digit3', 'KeyE', 'KeyR', 'Digit5', 'KeyT', 'Digit6', 'KeyY', 'Digit7', 'KeyU',
];
const LS_PROJ = 'vinnni.projeto', LS_MAP = 'vinnni.teclas';
// migra o que ficou salvo quando o app ainda se chamava "ressoa"
[[LS_PROJ, 'ressoa.projeto'], [LS_MAP, 'ressoa.teclas']].forEach(([novo, velho]) => {
  const v = localStorage.getItem(velho);
  if (v != null && localStorage.getItem(novo) == null) localStorage.setItem(novo, v);
  localStorage.removeItem(velho);
});
// família General MIDI (programa / 8) -> timbre do VINNNI
const GM_FAMILY = [0, 5, 7, 6, 2, 9, 9, 3, 4, 4, 3, 1, 1, 6, 5, 8];

// ---------------- projeto ----------------
const clone = o => JSON.parse(JSON.stringify(o));
const synthInst = i => ({ kind: 'synth', preset: i, p: clone(PRESETS[i]) });
const drumInst = () => ({ kind: 'drums', tune: 1, decay: 1, tone: 0.5 });
const newTrack = (inst, vol = 0.8) => ({ inst, vol, mute: false, notes: [] });
function defaultProject() {
  return {
    app: 'vinnni', versao: 1, bpm: 100, bars: 4, quant: 3, metro: true, metroVol: 0.6, volume: 0.8,
    fx: { reverb: 0.25, delay: 0.15, feedback: 0.35, drive: 0 },
    tracks: [newTrack(synthInst(0)), newTrack(synthInst(2)), newTrack(drumInst()), newTrack(synthInst(1), 0.6)],
    // guia de harmonia: tom (0 = Dó), progressão, duração de cada acorde e acompanhamento (índices em HARM)
    harm: { on: false, key: 0, prog: 0, dur: 1, acomp: 0 },
  };
}
function normProject(p) {
  const r = Object.assign(defaultProject(), p);
  r.harm = Object.assign(defaultProject().harm, p.harm);
  if (!HARM.PROGS[r.harm.prog]) r.harm.prog = 0;
  return r;
}
function validProject(p) {
  return p && Array.isArray(p.tracks) && p.tracks.length === 4 && p.tracks.every(t => t.inst && Array.isArray(t.notes));
}
function loadProject() {
  try {
    const p = JSON.parse(localStorage.getItem(LS_PROJ));
    if (validProject(p)) return normProject(p);
  } catch (e) { /* ignora */ }
  return defaultProject();
}
let proj = loadProject();

const codeLabel = c => c.replace(/^Key/, '').replace(/^Digit/, '');
const defaultMap = () => DEFAULT_CODES.map(c => ({ code: c, label: codeLabel(c) }));
let keyMap;
try {
  keyMap = JSON.parse(localStorage.getItem(LS_MAP));
  if (!Array.isArray(keyMap) || keyMap.length !== 24) keyMap = defaultMap();
} catch (e) { keyMap = defaultMap(); }

let saveTimer = null;
function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try { localStorage.setItem(LS_PROJ, JSON.stringify(proj)); } catch (e) { /* ignora */ }
  }, 300);
}
const saveMap = () => localStorage.setItem(LS_MAP, JSON.stringify(keyMap));

// ---------------- estado da interface ----------------
let mode = 'som', sel = 0, octave = 4;
let mapping = false, mapSel = null;
const live = {};                 // teclas seguradas agora
const drumFlash = new Array(12).fill(0);
let undoStack = [];
let toast = null;

function say(text, ms = 2200) { toast = { text, until: performance.now() + ms }; }

// ---------------- áudio ----------------
let ctx = null, eng = null;
function ensureAudio() {
  if (!ctx) {
    ctx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive' });
    eng = new Engine(ctx);
    applyEngine(eng);
  }
  if (ctx.state === 'suspended') ctx.resume();
}
function applyEngine(e) {
  e.setFx(proj.fx, proj.bpm);
  e.setVolume(proj.volume);
  proj.tracks.forEach((t, i) => e.setTrack(i, t.vol, t.mute));
  // canal 4: acompanhamento da Harmonia ou o fundo das músicas
  if (mode === 'musica') e.setTrack(4, S.fundo, false);
  else e.setTrack(4, ACOMP_VOL, !proj.harm.on);
}
function play(ti, midi, vel, t, e = eng) {
  const inst = proj.tracks[ti].inst;
  if (inst.kind === 'drums') return e.playDrum(ti, inst, midi - 36, vel, t);
  return e.playSynth(ti, inst.p, midi, vel, t);
}
const baseMidi = () => 12 * (octave + 1);
const isDrums = (ti = sel) => proj.tracks[ti].inst.kind === 'drums';
const keyMidi = k => isDrums() ? 36 + k : baseMidi() + k;

// ---------------- fita (sequenciador) ----------------
const T = { playing: false, recording: false, time0: 0, beat0: 0, sched: 0, timer: null, voices: [] };
const skipUntil = new WeakMap(); // nota recém-gravada não toca de novo na mesma volta
const loopLen = () => proj.bars * 4;
const nowBeat = () => T.beat0 + (ctx.currentTime - T.time0) * proj.bpm / 60;
const beatTime = b => T.time0 + (b - T.beat0) * 60 / proj.bpm;

function startTransport(from) {
  ensureAudio();
  T.playing = true;
  T.time0 = ctx.currentTime + 0.06;
  T.beat0 = from;
  T.sched = from;
  clearInterval(T.timer);
  T.timer = setInterval(tick, 25);
  tick();
  updateButtons();
}
function stopTransport() {
  if (T.recording) finishRecording();
  if (!T.playing) return;
  T.playing = false;
  clearInterval(T.timer);
  T.voices.forEach(v => v.kill());
  T.voices = [];
  updateButtons();
}
function tick() {
  const L = loopLen(), from = T.sched, to = nowBeat() + 0.12 * proj.bpm / 60;
  if (to <= from) return;
  // metrônomo (sempre toca na contagem antes de gravar)
  for (let b = Math.ceil(from); b < to; b++) {
    if (b < 0) eng.click(beatTime(b), (b + 4) % 4 === 0, Math.max(proj.metroVol, 0.4));
    else if (proj.metro) eng.click(beatTime(b), b % 4 === 0, proj.metroVol);
  }
  const f = Math.max(from, 0);
  if (to > f) {
    const k0 = Math.floor(f / L), k1 = Math.floor((to - 1e-9) / L);
    for (let k = k0; k <= k1; k++) {
      proj.tracks.forEach((tr, ti) => {
        if (tr.mute) return;
        for (const n of tr.notes) {
          const ab = n.t + k * L;
          if (ab < f || ab >= to) continue;
          if (skipUntil.has(n) && ab < skipUntil.get(n)) continue;
          const t = beatTime(ab);
          const v = play(ti, n.n, n.v, t);
          const tEnd = beatTime(ab + n.d);
          v.release(tEnd);
          v.end = tEnd + 6;
          T.voices.push(v);
          visualHit(ti, n.n, t, tEnd);
        }
      });
      for (const n of acompNotes()) {
        const ab = n.t + k * L;
        if (ab < f || ab >= to) continue;
        const t = beatTime(ab), v = eng.playSynth(4, PRESETS[n.p], n.n, n.v, t), tEnd = beatTime(ab + n.d);
        v.release(tEnd);
        v.end = tEnd + 6;
        T.voices.push(v);
      }
    }
  }
  T.sched = to;
  if (T.voices.length > 200) T.voices = T.voices.filter(v => v.end > ctx.currentTime);
}
function visualHit(ti, midi, t, tEnd) {
  const delay = Math.max(0, (t - ctx.currentTime) * 1000);
  const durMs = Math.max(80, (tEnd - t) * 1000);
  setTimeout(() => {
    if (proj.tracks[ti].inst.kind === 'drums') drumFlash[((midi - 36) % 12 + 12) % 12] = performance.now();
    if (ti !== sel) return;
    const k = midi - keyMidi(0);
    const el = keyEls[k];
    if (!el) return;
    el.classList.add('on');
    setTimeout(() => { if (live[k] == null) el.classList.remove('on'); }, durMs);
  }, delay);
}
function togglePlay() {
  if (mode === 'musica') return songToggle();
  if (T.playing) stopTransport(); else startTransport(0);
}
function toggleRecord() {
  ensureAudio();
  if (T.recording) { finishRecording(); updateButtons(); return; }
  pushUndo();
  T.recording = true;
  if (!T.playing) startTransport(-4); // contagem de 1 compasso
  updateButtons();
}
function finishRecording() {
  for (const k in live) if (live[k].recAbs != null) { commitNote(live[k]); live[k].recAbs = null; }
  T.recording = false;
}
function commitNote(l) {
  const L = loopLen(), nb = nowBeat();
  let start = Math.max(0, l.recAbs), dur = Math.max(0.05, nb - Math.max(0, l.recAbs));
  const q = QUANTS[proj.quant][1];
  if (q) {
    start = Math.round(start / q) * q;
    dur = Math.max(q, Math.round(dur / q) * q);
  }
  const absStart = start;
  const t = ((start % L) + L) % L;
  const note = { t: +t.toFixed(4), d: +Math.min(dur, L).toFixed(4), n: l.midi, v: +l.vel.toFixed(2) };
  proj.tracks[l.ti].notes.push(note);
  skipUntil.set(note, absStart + L / 2);
  save();
}

// ---------------- tocar ao vivo ----------------
function noteOn(k, vel) {
  ensureAudio();
  if (live[k]) return;
  const midi = keyMidi(k);
  const voice = play(sel, midi, vel, ctx.currentTime);
  let recAbs = null;
  if (mode === 'musica') songInput(midi);
  if (T.recording && T.playing) {
    const b = nowBeat();
    if (b >= -0.5) recAbs = b;
  }
  live[k] = { voice, midi, vel, ti: sel, recAbs };
  if (isDrums()) drumFlash[k % 12] = performance.now();
  keyEls[k] && keyEls[k].classList.add('on');
}
function noteOff(k) {
  const l = live[k];
  if (!l) return;
  delete live[k];
  l.voice.release(ctx.currentTime);
  if (l.recAbs != null && T.recording) commitNote(l);
  keyEls[k] && keyEls[k].classList.remove('on');
}
function releaseAll() { Object.keys(live).forEach(k => noteOff(+k)); }
function setOctave(d) {
  releaseAll();
  octave = clamp(octave + d, 1, 7);
  renderKeyLabels();
  say('Oitava ' + octave);
}

// ---------------- harmonia ----------------
const ACOMP_VOL = 0.55;
const hProg = () => HARM.PROGS[proj.harm.prog];
const hDur = () => HARM.DURS[proj.harm.dur][1];
let harmStep = 0;              // acorde escolhido à mão quando a fita está parada
let acompCache = { sig: '', notes: [] };
function acompNotes() {
  const h = proj.harm;
  if (!h.on || !h.acomp) return [];
  const sig = [h.key, h.prog, h.dur, h.acomp, proj.bars].join();
  if (acompCache.sig !== sig) acompCache = { sig, notes: HARM.accompany(h, loopLen()) };
  return acompCache.notes;
}
// índice do acorde atual: segue a fita quando ela toca; parada, usa o escolhido à mão
function harmIndex() {
  const n = hProg().acordes.length;
  if (T.playing && ctx) {
    const b = nowBeat();
    return b < 0 ? 0 : Math.floor((b % loopLen()) / hDur()) % n;
  }
  return ((harmStep % n) + n) % n;
}
// aumenta o loop se a progressão não couber nele
function fitBars() {
  const need = hProg().acordes.length * hDur() / 4;
  if (proj.bars >= need) return;
  proj.bars = BARS.find(b => b >= need) || 32;
  say(`Loop: ${proj.bars} compassos para caber a progressão`, 3000);
}
// toca o acorde atual (com a mesma condução de vozes do acompanhamento)
function previewChord() {
  ensureAudio();
  const i = harmIndex(), notes = HARM.accompany({ ...proj.harm, acomp: 1 }, hProg().acordes.length * hDur())
    .filter(n => Math.abs(n.t - i * hDur()) < 1e-6);
  notes.forEach(n => eng.playSynth(4, PRESETS[n.p], n.n, n.v, ctx.currentTime).release(ctx.currentTime + 1.2));
}
function stepChord(d) {
  harmStep = harmIndex() + d;
  updateLights();
  previewChord();
}
let lightSig = '';
function updateLights() {
  const h = proj.harm, on = h.on && !isDrums() && mode !== 'musica';
  const idx = on ? harmIndex() : -1;
  const sig = on ? [h.key, h.prog, idx].join() : 'off';
  if (sig === lightSig) return;
  lightSig = sig;
  const gd = on ? HARM.guide(h.key, hProg().modo, hProg().acordes[idx]) : null;
  keyEls.forEach((el, k) => {
    for (const c of ['root', 'chord', 'scale', 'out']) el.classList.toggle('h-' + c, !!gd && gd[k % 12] === c);
  });
}
function toggleHarm() {
  const h = proj.harm;
  if (mode === 'musica') leaveSongMode();
  if (!h.on) { h.on = true; mode = 'harm'; harmStep = 0; fitBars(); say('Guia de harmonia ligado'); }
  else if (mode !== 'harm') mode = 'harm';
  else { h.on = false; mode = 'som'; say('Guia de harmonia desligado'); }
  changed();
}

// ---------------- desfazer ----------------
function pushUndo() {
  undoStack.push(JSON.stringify(proj.tracks.map(t => t.notes)));
  if (undoStack.length > 30) undoStack.shift();
}
function doUndo() {
  if (!undoStack.length) return say('Nada para desfazer');
  JSON.parse(undoStack.pop()).forEach((n, i) => { proj.tracks[i].notes = n; });
  save();
  say('Desfeito');
}

// ---------------- botões giratórios ----------------
const lin = (a, b) => ({ toN: v => (v - a) / (b - a), fromN: n => a + n * (b - a) });
const logS = (a, b) => ({ toN: v => Math.log(v / a) / Math.log(b / a), fromN: n => a * Math.pow(b / a, n) });
const fmtTime = v => v < 1 ? Math.round(v * 1000) + ' ms' : v.toFixed(2) + ' s';
const fmtHz = v => v < 1000 ? Math.round(v) + ' Hz' : (v / 1000).toFixed(1) + ' kHz';
const pct = v => Math.round(v * 100) + '%';
const mult = v => '×' + v.toFixed(2);

function cont(label, get, set, scale, fmt, def) {
  return {
    label,
    get: () => clamp(scale.toN(get())),
    set: n => { set(scale.fromN(clamp(n))); changed(); },
    text: () => fmt(get()),
    reset: def ? () => { set(def()); changed(); } : null,
  };
}
function choice(label, opts, get, set) {
  return {
    label, steps: opts.length,
    get: () => opts.length > 1 ? get() / (opts.length - 1) : 0,
    set: n => { const i = Math.round(clamp(n) * (opts.length - 1)); if (i !== get()) { set(i); changed(); } },
    text: () => opts[get()],
  };
}
function knobsFor() {
  const tr = () => proj.tracks[sel];
  const inst = () => tr().inst;
  switch (mode) {
    case 'som': {
      const k1 = choice('Instrumento', INSTR,
        () => inst().kind === 'drums' ? DRUM_IDX : inst().preset,
        i => { tr().inst = i === DRUM_IDX ? drumInst() : synthInst(i); releaseAll(); renderKeyLabels(); });
      if (inst().kind === 'drums') {
        return [k1,
          cont('Afinação', () => inst().tune, v => { inst().tune = v; }, logS(0.5, 2), mult, () => 1),
          cont('Duração', () => inst().decay, v => { inst().decay = v; }, lin(0.3, 2.5), mult, () => 1),
          cont('Brilho', () => inst().tone, v => { inst().tone = v; }, lin(0, 1), pct, () => 0.5)];
      }
      const p = () => inst().p, orig = () => PRESETS[inst().preset];
      return [k1,
        cont('Ataque', () => p().a, v => { p().a = v; }, logS(0.001, 3), fmtTime, () => orig().a),
        cont('Soltura', () => p().r, v => { p().r = v; }, logS(0.02, 5), fmtTime, () => orig().r),
        cont('Brilho', () => p().cut, v => { p().cut = v; }, logS(150, 16000), fmtHz, () => orig().cut)];
    }
    case 'fx': {
      const fx = proj.fx;
      return [
        cont('Reverb', () => fx.reverb, v => { fx.reverb = v; }, lin(0, 1), pct, () => 0.25),
        cont('Eco', () => fx.delay, v => { fx.delay = v; }, lin(0, 1), pct, () => 0.15),
        cont('Repetições', () => fx.feedback, v => { fx.feedback = v; }, lin(0, 1), pct, () => 0.35),
        cont('Distorção', () => fx.drive, v => { fx.drive = v; }, lin(0, 1), pct, () => 0)];
    }
    case 'fita':
      return [
        cont('Velocidade', () => proj.bpm, v => setBpm(Math.round(v)), lin(40, 220), v => v + ' bpm', () => 100),
        choice('Compassos', BARS.map(String), () => Math.max(0, BARS.indexOf(proj.bars)), i => { proj.bars = BARS[i]; }),
        choice('Quantizar', QUANTS.map(q => q[0]), () => proj.quant, i => { proj.quant = i; }),
        cont('Metrônomo', () => proj.metroVol, v => { proj.metroVol = v; }, lin(0, 1), pct, () => 0.6)];
    case 'harm': {
      const h = proj.harm, modo = hProg().modo;
      return [
        choice('Tom', HARM.CIRCLE.map(k => HARM.keyShort(k, modo)), () => HARM.CIRCLE.indexOf(h.key), i => { h.key = HARM.CIRCLE[i]; }),
        choice('Progressão', HARM.PROGS.map(p => p.nome), () => h.prog, i => { h.prog = i; harmStep = 0; fitBars(); }),
        choice('Acorde dura', HARM.DURS.map(d => d[0]), () => h.dur, i => { h.dur = i; fitBars(); }),
        choice('Acompanhar', HARM.ACOMP, () => h.acomp, i => { h.acomp = i; })];
    }
    case 'musica':
      return [
        choice('Música', songList().map(s => s.curto), () => S.idx, i => selectSong(i)),
        choice('Modo', SONG_MODOS, () => S.modo, i => { songStop(); S.modo = i; S.done = null; songReset(); saveSongCfg(); }),
        cont('Velocidade', () => S.speed, v => setSongSpeed(Math.round(v * 20) / 20), lin(0.4, 1.5), pct, () => 1),
        cont('Fundo', () => S.fundo, v => { S.fundo = v; saveSongCfg(); }, lin(0, 1), pct, () => 0.6)];
    case 'mix':
      return [0, 1, 2, 3].map(i => cont('Faixa ' + (i + 1), () => proj.tracks[i].vol, v => { proj.tracks[i].vol = v; }, lin(0, 1), pct, () => 0.8));
  }
}
function setBpm(v) {
  if (T.playing) {
    const nb = nowBeat();
    T.beat0 = nb;
    T.time0 = ctx.currentTime;
  }
  proj.bpm = v;
}
function changed() {
  save();
  if (eng) applyEngine(eng);
  renderKnobs();
  updateButtons();
  updateLights();
}

let knobs = [];
const knobEls = [];
function buildKnobs() {
  const host = $('#knobs');
  for (let i = 0; i < 4; i++) {
    const cell = document.createElement('div');
    cell.className = 'cell knobcell';
    cell.style.gridColumn = `${10 + i * 2} / ${12 + i * 2}`;
    cell.style.gridRow = '1';
    cell.style.setProperty('--c', COLORS[i]);
    cell.innerHTML = '<div class="klab"><i></i><span></span></div><div class="knob"><div class="rot"></div><div class="cap"></div></div><div class="kval"></div>';
    host.appendChild(cell);
    const knob = cell.querySelector('.knob');
    knobEls.push({ cell, knob, lab: cell.querySelector('.klab span'), val: cell.querySelector('.kval') });
    attachKnob(knob, () => knobs[i]);
  }
  attachKnob($('#kvol'), () => cont('Volume', () => proj.volume, v => { proj.volume = v; }, lin(0, 1), pct, () => 0.8));
}
function attachKnob(el, getDesc) {
  let drag = null;
  el.addEventListener('pointerdown', e => {
    ensureAudio();
    el.setPointerCapture(e.pointerId);
    drag = { x: e.clientX, y: e.clientY, n: getDesc().get() };
  });
  el.addEventListener('pointermove', e => {
    if (!drag) return;
    const d = (ROTATED() ? e.clientX - drag.x : drag.y - e.clientY) / (e.shiftKey ? 700 : 180);
    getDesc().set(drag.n + d);
  });
  const end = () => { drag = null; };
  el.addEventListener('pointerup', end);
  el.addEventListener('pointercancel', end);
  el.addEventListener('wheel', e => {
    e.preventDefault();
    const desc = getDesc();
    const step = desc.steps ? 1 / (desc.steps - 1) : (e.shiftKey ? 0.005 : 0.025);
    desc.set(desc.get() + (e.deltaY < 0 ? step : -step));
  }, { passive: false });
  el.addEventListener('dblclick', () => { const d = getDesc(); if (d.reset) d.reset(); });
}
function renderKnobs() {
  knobs = knobsFor();
  knobs.forEach((k, i) => {
    const e = knobEls[i];
    e.lab.textContent = k.label;
    e.val.textContent = k.text();
    e.knob.style.setProperty('--n', k.get());
    e.knob.title = k.label;
  });
  $('#kvol').style.setProperty('--n', proj.volume);
}

// ---------------- botões ----------------
const ICONS = {
  som: '<path d="M3 12c2-6 4-6 6 0s4 6 6 0 4-6 6 0"/>',
  fx: '<path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5L18 18M6 18l2.5-2.5M15.5 8.5L18 6"/>',
  fita: '<circle cx="7" cy="11" r="3.5"/><circle cx="17" cy="11" r="3.5"/><path d="M7 14.5h10"/>',
  mix: '<path d="M6 4v16M12 4v16M18 4v16"/><path d="M4 9h4M10 15h4M16 7h4"/>',
  metro: '<path d="M8 21h8l-3-17h-2z"/><path d="M12 15l5-7"/>',
  undo: '<path d="M9 6L4 11l5 5"/><path d="M4 11h10a5 5 0 0 1 0 10h-4"/>',
  clear: '<circle cx="6" cy="18" r="2.5"/><circle cx="18" cy="18" r="2.5"/><path d="M8 16L19 4M16 16L5 4"/>',
  save: '<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>',
  open: '<path d="M12 20V9M7 13l5-5 5 5M5 4h14"/>',
  midi: '<circle cx="12" cy="12" r="8.5"/><path d="M8 12h.01M16 12h.01M12 8h.01M9.2 9.2h.01M14.8 9.2h.01"/>',
  wav: '<path d="M4 12h1M7 8v8M10 5v14M13 9v6M16 7v10M19 11v2"/>',
  keys: '<rect x="3" y="6" width="18" height="12" rx="2"/><path d="M7 10h.01M11 10h.01M15 10h.01M8 14h8"/>',
  harm: '<circle cx="8" cy="18" r="2.3"/><circle cx="12" cy="12" r="2.3"/><circle cx="16" cy="6" r="2.3"/><path d="M10.3 16.3l-.6.6M14.3 10.3l-.6.6"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.3-1 .8-1 1.5v.5M12 17h.01"/>',
  octd: '<path d="M15 6l-6 6 6 6"/>',
  octu: '<path d="M9 6l6 6-6 6"/>',
  panic: '<path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M17 9l4 6M21 9l-4 6"/>',
  rec: '<circle cx="12" cy="12" r="6"/>',
  musica: '<path d="M9 18V6l10-2v12"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="16.5" cy="16" r="2.5"/>',
  play: '<path d="M8 5l11 7-11 7z" fill="currentColor"/>',
  stop: '<rect x="6" y="6" width="12" height="12" rx="1" fill="currentColor"/>',
};
// [id, linha, coluna, rótulo, dica]
const BUTTONS = [
  ['som', 2, 1, 'Som', 'Modo SOM: escolher instrumento e timbre'],
  ['fx', 2, 2, 'Efeitos', 'Modo EFEITOS: reverb, eco e distorção'],
  ['fita', 2, 3, 'Fita', 'Modo FITA: velocidade, loop e gravação'],
  ['mix', 2, 4, 'Mixer', 'Modo MIXER: volume e mudo das faixas'],
  ['t0', 2, 5, 'Faixa', 'Faixa 1'], ['t1', 2, 6, 'Faixa', 'Faixa 2'], ['t2', 2, 7, 'Faixa', 'Faixa 3'], ['t3', 2, 8, 'Faixa', 'Faixa 4'],
  ['metro', 2, 9, 'Metrôn.', 'Liga/desliga o metrônomo'],
  ['undo', 2, 10, 'Desfazer', 'Desfaz a última gravação'],
  ['clear', 2, 11, 'Limpar', 'Apaga as notas da faixa escolhida'],
  ['save', 2, 12, 'Salvar', 'Baixa o projeto (.json)'],
  ['open', 2, 13, 'Abrir', 'Abre um projeto .json ou um MIDI .mid'],
  ['midi', 2, 14, 'MIDI', 'Baixa as notas em MIDI (.mid)'],
  ['wav', 2, 15, 'WAV', 'Grava o loop num arquivo de áudio .wav'],
  ['keys', 2, 16, 'Teclas', 'Editar quais teclas do computador tocam cada nota'],
  ['help', 2, 17, 'Ajuda', 'Como usar'],
  ['octd', 3, 1, 'Oitava −', 'Uma oitava abaixo (seta ←)'],
  ['octu', 3, 2, 'Oitava +', 'Uma oitava acima (seta →)'],
  ['panic', 3, 3, 'Silêncio', 'Para todos os sons'],
  ['musica', 5, 3, 'Músicas', 'Modo MÚSICAS: aprenda a tocar músicas prontas'],
  ['harm', 0, 0, 'Harmonia', 'Guia de harmonia: acende as notas que combinam com o acorde'],
  ['rec', 4, 1, 'Gravar', 'Gravar na faixa escolhida'],
  ['play', 4, 2, 'Tocar', 'Tocar / parar (Espaço)'],
  ['stop', 4, 3, 'Parar', 'Parar'],
];
const btnEls = {};
function buildButtons() {
  for (const [id, row, col, label, tip] of BUTTONS) {
    const b = document.createElement('button');
    b.className = 'btn' + (id === 'rec' ? ' rec' : '');
    if (row) { b.style.gridRow = row; b.style.gridColumn = col; }
    b.title = tip;
    if (id[0] === 't' && id.length === 2) {
      const i = +id[1];
      b.style.setProperty('--c', COLORS[i]);
      b.innerHTML = `<div class="disc"><span class="num">${i + 1}</span></div><span class="lbl"></span><div class="tbar"></div>`;
    } else {
      b.innerHTML = `<div class="disc"><svg viewBox="0 0 24 24">${ICONS[id]}</svg></div><span class="lbl">${label}</span>`;
    }
    b.addEventListener('click', () => { ensureAudio(); onButton(id); });
    (row ? $('#buttons') : $('#volcol')).appendChild(b);
    btnEls[id] = b;
  }
}
function onButton(id) {
  if (id === 'harm') return toggleHarm();
  if (id === 'musica') return mode === 'musica' ? undefined : enterSongMode();
  if (MODES[id]) {
    if (mode === 'musica') leaveSongMode();
    mode = id;
    changed();
    return;
  }
  if (/^t\d$/.test(id)) {
    const i = +id[1];
    if (mode === 'mix') { proj.tracks[i].mute = !proj.tracks[i].mute; changed(); return; }
    if (mode === 'musica' && proj.tracks[i].inst.kind === 'drums') return say('Escolha uma faixa com instrumento de notas');
    releaseAll();
    sel = i;
    renderKnobs();
    renderKeyLabels();
    updateButtons();
    return;
  }
  switch (id) {
    case 'metro': proj.metro = !proj.metro; changed(); say(proj.metro ? 'Metrônomo ligado' : 'Metrônomo desligado'); break;
    case 'undo': doUndo(); break;
    case 'clear':
      if (!proj.tracks[sel].notes.length) return say('A faixa já está vazia');
      if (confirm(`Apagar todas as notas da faixa ${sel + 1}?`)) { pushUndo(); proj.tracks[sel].notes = []; save(); say('Faixa limpa'); }
      break;
    case 'save': download(JSON.stringify(proj, null, 1), 'vinnni-projeto.json', 'application/json'); break;
    case 'open': $('#fileIn').click(); break;
    case 'midi': exportMidi(); break;
    case 'wav': exportWav(); break;
    case 'keys': setMapping(!mapping); break;
    case 'help': $('#help').hidden = false; break;
    case 'octd': setOctave(-1); break;
    case 'octu': setOctave(1); break;
    case 'panic': songStop(); stopTransport(); releaseAll(); eng.killAll(); break;
    case 'rec': if (mode === 'musica') say('Para gravar, saia do modo Músicas'); else toggleRecord(); break;
    case 'play': togglePlay(); break;
    case 'stop': songStop(); stopTransport(); break;
  }
}
function updateButtons() {
  for (const m in MODES) btnEls[m].classList.toggle('active', mode === m);
  btnEls.harm.classList.toggle('active', proj.harm.on);
  btnEls.harm.classList.toggle('viewing', mode === 'harm');
  proj.tracks.forEach((t, i) => {
    const b = btnEls['t' + i];
    b.classList.toggle('active', sel === i);
    b.classList.toggle('muted', t.mute);
    b.querySelector('.lbl').textContent = t.inst.kind === 'drums' ? 'Bateria' : PRESETS[t.inst.preset].nome.split(' ')[0];
  });
  btnEls.metro.classList.toggle('active', proj.metro);
  btnEls.keys.classList.toggle('active', mapping);
  btnEls.rec.classList.toggle('active', T.recording);
  btnEls.play.classList.toggle('active', T.playing || S.playing);
}

// ---------------- teclado na tela ----------------
const keyEls = [];
function buildKeys() {
  const whites = $('#whites'), blacks = $('#blackrow');
  // fileira preta em 28 meias-colunas (cada tecla branca = 2). Por oitava: C# ocupa 1,5 tecla (Dó + ½ Ré),
  // D# 1,5 (½ Ré + Mi), F# 1,5 (Fá + ½ Sol), G# 1 (½ Sol + ½ Lá), A# 1,5 (½ Lá + Si): sem buracos
  const BLACK_CELL = { 1: [0, 3], 3: [3, 3], 6: [6, 3], 8: [9, 2], 10: [11, 3] };
  for (let k = 0; k < 24; k++) {
    const cell = BLACK_CELL[k % 12];
    if (!cell) continue;
    const bg = Object.assign(document.createElement('div'), { className: 'bg' });
    bg.style.gridColumn = `${Math.floor(k / 12) * 14 + cell[0] + 1} / span ${cell[1]}`;
    blacks.appendChild(bg);
  }
  for (let k = 0; k < 24; k++) {
    const oct = Math.floor(k / 12), s = k % 12;
    const el = document.createElement('div');
    el.innerHTML = '<span class="nn"></span><span class="klbl"></span>';
    if (WHITE.includes(s)) {
      el.className = 'wk';
      whites.appendChild(el);
    } else {
      el.className = 'bk';
      // a bolinha fica na posição original (entre duas teclas brancas); só o fundo segue BLACK_CELL
      el.style.left = ((oct * 7 + BLACK_AFTER[s] + 1) / 14 * 100) + '%';
      blacks.appendChild(el);
    }
    keyEls[k] = el;
    const vel = e => {
      const r = el.getBoundingClientRect();
      if (!el.className.startsWith('wk')) return 0.8;
      return 0.45 + 0.55 * clamp(ROTATED() ? (r.right - e.clientX) / r.width : (e.clientY - r.top) / r.height);
    };
    el.addEventListener('pointerdown', e => {
      e.preventDefault();
      if (el.hasPointerCapture && el.hasPointerCapture(e.pointerId)) el.releasePointerCapture(e.pointerId);
      if (mapping) { mapSel = k; renderKeyLabels(); }
      noteOn(k, vel(e));
    });
    el.addEventListener('pointerenter', e => { if (e.buttons & 1 && !mapping) noteOn(k, vel(e)); });
    el.addEventListener('pointerup', () => noteOff(k));
    el.addEventListener('pointerleave', () => noteOff(k));
    el.addEventListener('pointercancel', () => noteOff(k));
  }
  renderKeyLabels();
}
function renderKeyLabels() {
  keyEls.forEach((el, k) => {
    const m = keyMap[k];
    const white = el.classList.contains('wk');
    el.querySelector('.klbl').textContent = TOUCH ? (white && !isDrums() ? PT_NOTE[k % 12] : '') : (m ? m.label : '');
    const nn = el.querySelector('.nn');
    if (nn) nn.textContent = (!isDrums() && k % 12 === 0) ? 'C' + (octave + k / 12) : '';
    el.classList.toggle('mapsel', mapping && mapSel === k);
  });
  updateLights();
}
function keyLabel(e) {
  if (e.code === 'Space') return 'Espaço';
  if (e.key && e.key.length === 1) return e.key.toUpperCase();
  return codeLabel(e.code).replace('Numpad', 'Num').slice(0, 6);
}
function setMapping(on) {
  mapping = on;
  mapSel = on ? 0 : null;
  $('#mapPanel').hidden = !on;
  renderKeyLabels();
  updateButtons();
}
$('#mapReset').onclick = () => { keyMap = defaultMap(); saveMap(); renderKeyLabels(); };
$('#mapClear').onclick = () => { keyMap = keyMap.map(() => null); saveMap(); mapSel = 0; renderKeyLabels(); };
$('#mapDone').onclick = () => setMapping(false);

// ---------------- teclado do computador ----------------
addEventListener('keydown', e => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (!$('#help').hidden) { if (e.key === 'Escape') $('#help').hidden = true; return; }
  if (mapping && mapSel !== null) {
    e.preventDefault();
    if (e.repeat) return;
    if (e.code === 'Escape') { mapSel = null; }
    else if (e.code === 'Backspace' || e.code === 'Delete') { keyMap[mapSel] = null; }
    else {
      keyMap.forEach((m, i) => { if (m && m.code === e.code) keyMap[i] = null; });
      keyMap[mapSel] = { code: e.code, label: keyLabel(e) };
      mapSel = mapSel < 23 ? mapSel + 1 : null;
    }
    saveMap();
    renderKeyLabels();
    return;
  }
  if (mapping && e.code === 'Escape') { setMapping(false); return; }
  const k = keyMap.findIndex(m => m && m.code === e.code);
  if (k >= 0) {
    e.preventDefault();
    if (!e.repeat) noteOn(k, 0.8);
    return;
  }
  if (e.repeat) return;
  if (e.code === 'Space') { e.preventDefault(); togglePlay(); }
  else if (e.code === 'ArrowLeft') setOctave(-1);
  else if (e.code === 'ArrowRight') setOctave(1);
});
addEventListener('keyup', e => {
  const k = keyMap.findIndex(m => m && m.code === e.code);
  if (k >= 0) noteOff(k);
});
addEventListener('blur', releaseAll);

// ---------------- arquivos ----------------
function download(data, name, type) {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
const hasNotes = () => proj.tracks.some(t => t.notes.length) || acompNotes().length > 0;

function exportMidi() {
  if (!hasNotes()) return say('Grave alguma coisa primeiro');
  const tracks = proj.tracks.map((t, i) => {
    const drums = t.inst.kind === 'drums';
    return {
      name: `Faixa ${i + 1} - ${drums ? 'Bateria' : PRESETS[t.inst.preset].nome}`.normalize('NFD').replace(/[̀-ͯ]/g, ''),
      drums,
      program: drums ? 0 : PRESETS[t.inst.preset].gm,
      notes: t.notes.map(n => drums ? { ...n, n: GM_DRUM[((n.n - 36) % 12 + 12) % 12] } : n),
    };
  });
  const ac = acompNotes();
  [...new Set(ac.map(n => n.p))].forEach(p => tracks.push({
    name: ('Harmonia - ' + PRESETS[p].nome).normalize('NFD').replace(/[\u0300-\u036f]/g, ''),
    drums: false, program: PRESETS[p].gm, notes: ac.filter(n => n.p === p),
  }));
  // marcadores com o tom e o nome de cada acorde (aparecem em qualquer programa de MIDI)
  const markers = [];
  if (proj.harm.on) {
    const h = proj.harm, pr = hProg(), ascii = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .replace(/♭/g, 'b').replace(/♯/g, '#').replace(/°/g, 'dim');
    markers.push({ t: 0, text: ascii(`Tom: ${HARM.keyName(h.key, pr.modo)} - ${pr.nome}`) });
    for (let t = 0, i = 0; t < loopLen() - 1e-6; t += hDur(), i++) {
      const ch = pr.acordes[i % pr.acordes.length];
      markers.push({ t, text: ascii(`${HARM.chordName(h.key, pr.modo, ch)} (${ch.tok})`) });
    }
  }
  download(MIDI.exportFile(proj.bpm, tracks, markers), 'vinnni.mid', 'audio/midi');
}

async function exportWav() {
  if (!hasNotes()) return say('Grave alguma coisa primeiro');
  say('Gerando WAV...', 10000);
  const L = loopLen(), spb = 60 / proj.bpm, voltas = 2, sr = 44100;
  const dur = L * spb * voltas + 3;
  const oc = new OfflineAudioContext(2, Math.ceil(dur * sr), sr);
  const e2 = new Engine(oc);
  e2.setFx(proj.fx, proj.bpm);
  e2.master.gain.value = proj.volume;
  proj.tracks.forEach((t, i) => { e2.tracks[i].gain.value = t.mute ? 0 : t.vol; });
  e2.tracks[4].gain.value = ACOMP_VOL;
  e2.revSend.gain.value = proj.fx.reverb * 0.9;
  e2.delaySend.gain.value = proj.fx.delay * 0.7;
  e2.fb.gain.value = proj.fx.feedback * 0.85;
  e2.delay.delayTime.value = Math.min(1.9, spb * 0.75);
  e2.post.gain.value = 1 - proj.fx.drive * 0.45;
  for (let k = 0; k < voltas; k++) {
    proj.tracks.forEach((tr, ti) => {
      if (tr.mute) return;
      for (const n of tr.notes) {
        const t = 0.05 + (n.t + k * L) * spb;
        play(ti, n.n, n.v, t, e2).release(t + n.d * spb);
      }
    });
    for (const n of acompNotes()) {
      const t = 0.05 + (n.t + k * L) * spb;
      e2.playSynth(4, PRESETS[n.p], n.n, n.v, t).release(t + n.d * spb);
    }
  }
  const buf = await oc.startRendering();
  download(encodeWav(buf), 'vinnni.wav', 'audio/wav');
  say('WAV pronto!');
}
function encodeWav(buf) {
  const ch = buf.numberOfChannels, n = buf.length, sr = buf.sampleRate;
  const dv = new DataView(new ArrayBuffer(44 + n * ch * 2));
  const w = (o, s) => [...s].forEach((c, i) => dv.setUint8(o + i, c.charCodeAt(0)));
  w(0, 'RIFF'); dv.setUint32(4, 36 + n * ch * 2, true); w(8, 'WAVE'); w(12, 'fmt ');
  dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, ch, true);
  dv.setUint32(24, sr, true); dv.setUint32(28, sr * ch * 2, true); dv.setUint16(32, ch * 2, true); dv.setUint16(34, 16, true);
  w(36, 'data'); dv.setUint32(40, n * ch * 2, true);
  const data = [...Array(ch)].map((_, c) => buf.getChannelData(c));
  let o = 44;
  for (let i = 0; i < n; i++) for (let c = 0; c < ch; c++) { dv.setInt16(o, clamp(data[c][i], -1, 1) * 32767, true); o += 2; }
  return dv.buffer;
}

$('#fileIn').addEventListener('change', async e => {
  const f = e.target.files[0];
  e.target.value = '';
  if (!f) return;
  try {
    stopTransport();
    if (mode === 'musica' && !/\.json$/i.test(f.name)) {
      loadSongMidi(MIDI.parse(await f.arrayBuffer()), f.name);
      say('Aberto: ' + f.name + ' — escolha a parte no 1º botão', 4000);
      return;
    }
    if (/\.json$/i.test(f.name)) {
      const p = JSON.parse(await f.text());
      if (!validProject(p)) throw new Error('Esse arquivo não é um projeto do VINNNI');
      proj = normProject(p);
    } else {
      importMidi(MIDI.parse(await f.arrayBuffer()));
    }
    undoStack = [];
    save();
    if (eng) applyEngine(eng);
    renderKnobs();
    renderKeyLabels();
    updateButtons();
    say('Aberto: ' + f.name, 3000);
  } catch (err) {
    say('Erro: ' + err.message, 4000);
  }
});
function presetFromProgram(pg) {
  if (pg == null) return 0;
  const i = PRESETS.findIndex(p => p.gm === pg);
  return i >= 0 ? i : GM_FAMILY[pg >> 3];
}
function importMidi(m) {
  // as faixas de acompanhamento que o próprio VINNNI exporta não voltam como faixas
  const groups = m.groups.filter(g => g.notes.length && !/^Harmonia/.test(g.name || '')).slice(0, 4);
  if (!groups.length) throw new Error('O MIDI não tem notas');
  proj.bpm = clamp(m.bpm, 40, 220);
  let maxBeat = 0;
  groups.forEach(g => g.notes.forEach(n => { maxBeat = Math.max(maxBeat, n.t + n.d * 0.5); }));
  proj.bars = BARS.find(b => b * 4 >= maxBeat - 0.01) || 32;
  const L = loopLen();
  proj.tracks = [0, 1, 2, 3].map(i => {
    const g = groups[i];
    if (!g) return newTrack(synthInst(i === 3 ? 1 : 0), 0.7);
    const drums = g.ch === 9;
    const notes = g.notes.filter(n => n.t < L).map(n => {
      let nn = n.n;
      if (drums) {
        const di = GM_DRUM.indexOf(n.n);
        nn = 36 + (di >= 0 ? di : n.n <= 36 ? 0 : n.n <= 40 ? 2 : 4);
      }
      return { t: +n.t.toFixed(4), d: +n.d.toFixed(4), n: nn, v: +n.v.toFixed(2) };
    });
    return { inst: drums ? drumInst() : synthInst(presetFromProgram(g.program)), vol: 0.8, mute: false, notes };
  });
}
$('#helpClose').onclick = () => { $('#help').hidden = true; };
$('#help').addEventListener('click', e => { if (e.target.id === 'help') $('#help').hidden = true; });

// ---------------- tela ----------------
const cv = $('#scr'), g = cv.getContext('2d');
let scopeBuf = null;
function noteName(m) { return NOTE_NAMES[m % 12] + (Math.floor(m / 12) - 1); }
function drawScope(x, y, w, h, color) {
  if (!eng) return;
  if (!scopeBuf) scopeBuf = new Float32Array(eng.analyser.fftSize);
  eng.analyser.getFloatTimeDomainData(scopeBuf);
  let start = 0;
  for (let i = 1; i < 1024; i++) if (scopeBuf[i - 1] < 0 && scopeBuf[i] >= 0) { start = i; break; }
  g.strokeStyle = color;
  g.lineWidth = 1.5;
  g.beginPath();
  const n = 700;
  for (let i = 0; i < n; i++) {
    const px = x + i / (n - 1) * w, py = y + h / 2 - scopeBuf[start + i] * h * 0.9;
    i ? g.lineTo(px, py) : g.moveTo(px, py);
  }
  g.stroke();
}
function level() {
  if (!eng || !scopeBuf) return 0;
  let m = 0;
  for (let i = 0; i < 512; i++) m = Math.max(m, Math.abs(scopeBuf[i]));
  return m;
}
function draw() {
  requestAnimationFrame(draw);
  const dpr = window.devicePixelRatio || 1, W = cv.clientWidth, H = cv.clientHeight;
  if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) {
    cv.width = Math.round(W * dpr);
    cv.height = Math.round(H * dpr);
  }
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.fillStyle = '#0d0d0f';
  g.fillRect(0, 0, W, H);
  const fs = Math.max(10, Math.round(H / 10.5));
  const mono = s => `${s}px ui-monospace, Consolas, monospace`;
  const tr = proj.tracks[sel];
  const instName = tr.inst.kind === 'drums' ? 'Bateria' : PRESETS[tr.inst.preset].nome;

  // cabeçalho
  g.font = mono(fs);
  g.textBaseline = 'top';
  g.fillStyle = COLORS[sel];
  g.fillRect(8, 7, fs * 0.8, fs * 0.8);
  g.fillStyle = '#eee';
  g.fillText(mode === 'musica' ? '♪ ' + curSong().nome.toUpperCase() : `${sel + 1}  ${instName.toUpperCase()}`, 8 + fs * 1.3, 6,
    W - 16 - fs * 1.3 - g.measureText(MODES[mode]).width - fs);
  g.textAlign = 'right';
  g.fillStyle = '#888';
  const hOn = proj.harm.on;
  const curChord = hOn ? HARM.chordName(proj.harm.key, hProg().modo, hProg().acordes[harmIndex()]) : '';
  g.fillText(MODES[mode] + (hOn && mode !== 'harm' ? ' · ' : ''), W - 8 - (hOn && mode !== 'harm' ? g.measureText(curChord).width : 0), 6);
  if (hOn && mode !== 'harm') { g.fillStyle = HARM_COLOR; g.fillText(curChord, W - 8, 6); }
  g.textAlign = 'left';

  const x0 = 8, y0 = fs + 14, bw = W - 16, bh = H - y0 - fs - 12;
  const now = performance.now();

  if (mode === 'musica') {
    drawSong(x0, y0, bw, bh, fs, mono);
  } else if (mode === 'harm') {
    drawHarm(x0, y0, bw, bh, fs, mono);
  } else if (mode === 'som' && tr.inst.kind === 'drums') {
    const cols = 6, pw = bw / cols, ph = bh / 2;
    g.font = mono(Math.max(8, fs - 2));
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    DRUMS.forEach((name, i) => {
      const cx = x0 + (i % cols) * pw, cy = y0 + Math.floor(i / cols) * ph;
      const hot = now - drumFlash[i] < 140;
      g.fillStyle = hot ? '#e4572e' : '#1f1f23';
      g.fillRect(cx + 2, cy + 2, pw - 4, ph - 4);
      g.fillStyle = hot ? '#fff' : '#aaa';
      g.fillText(name.split(' ').map(w => w.slice(0, 7)).join(' '), cx + pw / 2, cy + ph / 2, pw - 6);
    });
    g.textAlign = 'left';
    g.textBaseline = 'top';
  } else if (mode === 'som') {
    const p = tr.inst.p;
    drawScope(x0, y0, bw, bh, 'rgba(255,255,255,.18)');
    // envelope ADSR
    const a = p.a, d = p.d, r = p.r, s = p.s, total = a + d + 0.6 + r;
    const ex = x0 + bw * 0.45, ew = bw * 0.55, ey = y0 + 4, eh = bh - 8;
    const X = v => ex + v / total * ew, Y = v => ey + eh - v * eh;
    g.strokeStyle = '#e4572e';
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(X(0), Y(0));
    g.lineTo(X(a), Y(1));
    g.lineTo(X(a + d), Y(s));
    g.lineTo(X(a + d + 0.6), Y(s));
    g.lineTo(X(total), Y(0));
    g.stroke();
    g.font = mono(fs - 1);
    g.fillStyle = '#ddd';
    g.fillText('timbre', x0, y0);
    g.font = mono(Math.round(fs * 1.4));
    g.fillStyle = '#fff';
    g.fillText(`${String(tr.inst.preset + 1).padStart(2, '0')}/${INSTR.length}`, x0, y0 + fs + 4);
  } else if (mode === 'fx') {
    drawScope(x0, y0, bw, bh, 'rgba(255,255,255,.15)');
    const vals = [proj.fx.reverb, proj.fx.delay, proj.fx.feedback, proj.fx.drive];
    const names = ['REVERB', 'ECO', 'REPET.', 'DISTORÇÃO'];
    const rh = bh / 4;
    g.font = mono(fs - 1);
    vals.forEach((v, i) => {
      const yy = y0 + i * rh;
      g.fillStyle = '#bbb';
      g.fillText(names[i], x0, yy + rh / 2 - fs / 2);
      const bx = x0 + bw * 0.35, bww = bw * 0.6;
      g.fillStyle = '#26262b';
      g.fillRect(bx, yy + rh * 0.25, bww, rh * 0.5);
      g.fillStyle = COLORS[i];
      g.fillRect(bx, yy + rh * 0.25, bww * v, rh * 0.5);
    });
  } else if (mode === 'mix') {
    const cw = bw / 4;
    g.font = mono(fs - 1);
    g.textAlign = 'center';
    proj.tracks.forEach((t, i) => {
      const cx = x0 + i * cw + cw / 2, bhh = bh - fs - 6;
      g.fillStyle = '#26262b';
      g.fillRect(cx - cw * 0.18, y0, cw * 0.36, bhh);
      g.fillStyle = t.mute ? '#444' : COLORS[i];
      g.fillRect(cx - cw * 0.18, y0 + bhh * (1 - t.vol), cw * 0.36, bhh * t.vol);
      g.fillStyle = t.mute ? '#e4572e' : '#bbb';
      g.fillText(t.mute ? 'MUDO' : String(i + 1), cx, y0 + bhh + 4);
    });
    g.textAlign = 'left';
  } else {
    // FITA: uma linha por faixa (piano roll)
    const L = loopLen(), lh = bh / 4;
    for (let b = 0; b <= L; b += 4) {
      g.fillStyle = b % 16 === 0 ? '#3a3a40' : '#24242a';
      g.fillRect(x0 + b / L * bw, y0, 1, bh);
    }
    proj.tracks.forEach((t, i) => {
      const ly = y0 + i * lh;
      if (i === sel) { g.fillStyle = 'rgba(255,255,255,.06)'; g.fillRect(x0, ly, bw, lh); }
      if (!t.notes.length) return;
      let lo = Infinity, hi = -Infinity;
      t.notes.forEach(n => { lo = Math.min(lo, n.n); hi = Math.max(hi, n.n); });
      const span = Math.max(1, hi - lo);
      g.fillStyle = t.mute ? '#444' : COLORS[i];
      t.notes.forEach(n => {
        const yy = ly + 2 + (1 - (n.n - lo) / span) * (lh - 6);
        g.fillRect(x0 + n.t / L * bw, yy, Math.max(2, n.d / L * bw - 1), 2.5);
      });
    });
    if (!hasNotes()) {
      g.fillStyle = '#777';
      g.font = mono(fs);
      g.textAlign = 'center';
      g.fillText('aperte ● para gravar', x0 + bw / 2, y0 + bh / 2 - fs / 2);
      g.textAlign = 'left';
    }
  }

  // cursor da fita (todos os modos, só em FITA desenha a linha)
  let pos = '---.-';
  if (T.playing && ctx) {
    const b = nowBeat(), L = loopLen();
    if (b < 0) {
      pos = 'conta ' + Math.ceil(-b);
      g.font = mono(Math.round(bh * 0.7));
      g.fillStyle = 'rgba(228,87,46,.9)';
      g.textAlign = 'center';
      g.fillText(String(Math.ceil(-b)), x0 + bw / 2, y0);
      g.textAlign = 'left';
    } else {
      const lp = b % L;
      pos = String(Math.floor(lp / 4) + 1).padStart(3, '0') + '.' + (Math.floor(lp % 4) + 1);
      if (mode === 'fita') {
        g.fillStyle = '#fff';
        g.fillRect(x0 + lp / L * bw, y0, 1.5, bh);
      }
    }
  }

  // rodapé
  g.font = mono(fs - 1);
  g.textBaseline = 'bottom';
  g.fillStyle = '#888';
  const foot = mode === 'musica' ? songFooter() : null;
  g.fillText(foot ? foot[0] : mode === 'harm' && !T.playing
    ? 'toque na tela: ◀ volta · avança ▶'
    : `OIT ${octave} · ${proj.bpm} BPM · ${proj.bars} COMP · ${QUANTS[proj.quant][0]}`, 8, H - 5);
  g.textAlign = 'right';
  g.fillStyle = T.recording ? '#e4572e' : '#ddd';
  const blink = T.recording && Math.floor(now / 400) % 2 ? '● ' : (T.recording ? '  ' : (T.playing ? '▶ ' : '■ '));
  g.fillText(foot ? foot[1] : blink + pos, W - 8, H - 5);
  g.textAlign = 'left';

  // camadas por cima
  if (mapping) {
    g.fillStyle = 'rgba(13,13,15,.88)';
    g.fillRect(0, y0 - 4, W, bh + 8);
    g.fillStyle = '#e4572e';
    g.font = mono(fs + 1);
    g.textBaseline = 'top';
    g.fillText('EDITAR TECLAS', x0, y0);
    g.fillStyle = '#ddd';
    g.font = mono(fs - 1);
    const lines = mapSel === null
      ? ['clique numa nota do teclado', 'Esc sai']
      : [`nota ${mapSel + 1}/24 (${NOTE_NAMES[mapSel % 12]}): aperte a tecla`, 'Backspace apaga · Esc pausa'];
    lines.forEach((l, i) => g.fillText(l, x0, y0 + (fs + 4) * (i + 1.4)));
  }
  if (toast && now < toast.until) {
    g.font = mono(fs);
    g.textBaseline = 'middle';
    const tw = Math.min(bw, g.measureText(toast.text).width + 20);
    g.fillStyle = '#f3f2ee';
    g.fillRect(W / 2 - tw / 2, H / 2 - fs, tw, fs * 2);
    g.fillStyle = '#111';
    g.textAlign = 'center';
    g.fillText(toast.text, W / 2, H / 2, tw - 10);
    g.textAlign = 'left';
  }
  g.textBaseline = 'top';
  updateLights();
  songLights();
  $('#grille').style.opacity = 0.55 + Math.min(0.45, level() * 1.2);
}

// ---------------- tela do modo HARMONIA ----------------
const HARM_COLOR = '#3fbfa8';
const CIRCLE_LBL = ['C', 'G', 'D', 'A', 'E', 'B', 'F♯', 'D♭', 'A♭', 'E♭', 'B♭', 'F'];
function drawHarm(x0, y0, bw, bh, fs, mono) {
  const h = proj.harm, pr = hProg(), n = pr.acordes.length, idx = harmIndex();
  const ch = pr.acordes[idx], nxt = pr.acordes[(idx + 1) % n];
  // círculo das quintas à direita
  const r = Math.min(bh * 0.46, bw * 0.19), cx = x0 + bw - r - 4, cy = y0 + bh / 2;
  const pos = pc => {
    const a = -Math.PI / 2 + HARM.CIRCLE.indexOf(pc) * Math.PI / 6;
    return [cx + Math.cos(a) * r * 0.78, cy + Math.sin(a) * r * 0.78];
  };
  g.strokeStyle = '#2c2c33';
  g.lineWidth = 1;
  g.beginPath(); g.arc(cx, cy, r * 0.78, 0, Math.PI * 2); g.stroke();
  // caminho da progressão pelo círculo
  g.strokeStyle = 'rgba(63,191,168,.35)';
  g.lineWidth = 1.5;
  g.beginPath();
  pr.acordes.concat(pr.acordes[0]).forEach((c, i) => {
    const [px, py] = pos((h.key + c.deg) % 12);
    i ? g.lineTo(px, py) : g.moveTo(px, py);
  });
  g.stroke();
  const rootPc = (h.key + ch.deg) % 12;
  g.font = mono(Math.max(7, fs - 3));
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  HARM.CIRCLE.forEach((pc, i) => {
    const [px, py] = pos(pc), inProg = pr.acordes.some(c => (h.key + c.deg) % 12 === pc);
    if (pc === rootPc) {
      g.fillStyle = HARM_COLOR;
      g.beginPath(); g.arc(px, py, fs * 0.75, 0, Math.PI * 2); g.fill();
    }
    if (pc === h.key) {
      g.strokeStyle = '#e4572e';
      g.lineWidth = 1.5;
      g.beginPath(); g.arc(px, py, fs * 0.85, 0, Math.PI * 2); g.stroke();
    }
    g.fillStyle = pc === rootPc ? '#0d0d0f' : inProg ? '#ddd' : '#55555c';
    g.fillText(CIRCLE_LBL[i], px, py + 1);
  });
  g.fillStyle = '#666';
  g.fillText('5ªs', cx, cy);

  // texto à esquerda
  const lw = bw - 2 * r - 14;
  g.textAlign = 'left';
  g.textBaseline = 'top';
  // tela baixa (celular): versão compacta, sem a linha do tom e com a função ao lado do acorde
  const compact = bh < fs * 8;
  const fn = HARM.funcao(ch), fnColor = { T: '#8fb3ff', S: '#e0b070', D: '#ff8a63' }[fn.sigla];
  if (!compact) {
    g.font = mono(fs - 1);
    g.fillStyle = '#999';
    g.fillText(`${HARM.keyName(h.key, pr.modo).toUpperCase()} · ${pr.nome}`, x0, y0, lw);
  }
  const big = Math.round(fs * (compact ? 1.7 : 2.3)), yb = compact ? y0 : y0 + fs + 4;
  g.font = `600 ${big}px ui-monospace, Consolas, monospace`;
  g.fillStyle = '#fff';
  const name = HARM.chordName(h.key, pr.modo, ch);
  g.fillText(name, x0, yb);
  const nw = g.measureText(name).width;
  g.font = mono(Math.round(fs * (compact ? 1 : 1.2)));
  g.fillStyle = '#e4572e';
  g.fillText(ch.rom, x0 + nw + 8, yb + big * 0.1);
  const rw = g.measureText(ch.rom).width;
  g.textAlign = 'right';
  g.fillStyle = '#777';
  const nx = '→ ' + HARM.chordName(h.key, pr.modo, nxt);
  g.fillText(nx, x0 + lw, yb + big * 0.1);
  const nxw = g.measureText(nx).width;
  g.textAlign = 'left';
  g.font = mono(fs - 1);
  g.fillStyle = fnColor;
  if (compact) g.fillText(fn.nome, x0 + nw + rw + 16, yb + big * 0.15, lw - nw - rw - nxw - 24);
  else g.fillText(fn.nome, x0, yb + big + 4, lw);
  // fileira com os acordes da progressão
  const sy = compact ? yb + big + 5 : yb + big + fs + 10, sh = Math.round(fs * (compact ? 1.35 : 1.5)), cw = lw / n;
  g.font = mono(Math.max(7, Math.min(fs - 1, Math.floor(cw / 4.2))));
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  pr.acordes.forEach((c, i) => {
    g.fillStyle = i === idx ? HARM_COLOR : '#1f1f23';
    g.fillRect(x0 + i * cw + 1, sy, cw - 2, sh);
    g.fillStyle = i === idx ? '#0d0d0f' : '#aaa';
    g.fillText(n > 8 ? c.rom.replace('7', '') : HARM.chordName(h.key, pr.modo, c), x0 + i * cw + cw / 2, sy + sh / 2 + 1, cw - 3);
  });
  g.textAlign = 'left';
  g.textBaseline = 'top';
  const cad = HARM.cadencia(pr, idx);
  if (sy + sh + 4 + fs * 0.8 <= y0 + bh) {
    g.font = mono(fs - 1);
    g.fillStyle = cad ? '#e4572e' : '#777';
    g.fillText(cad || pr.dica, x0, sy + sh + 4, lw);
  }
}
cv.addEventListener('pointerdown', e => {
  if (mode !== 'harm' || !proj.harm.on || T.playing) return;
  const r = cv.getBoundingClientRect();
  const fx = ROTATED() ? (e.clientY - r.top) / r.height : (e.clientX - r.left) / r.width;
  stepChord(fx < 1 / 3 ? -1 : 1);
});

// ---------------- início ----------------
buildButtons();
buildKnobs();
buildKeys();
renderKnobs();
updateButtons();
requestAnimationFrame(draw);
say('Clique numa tecla ou aperte Z X C...', 3500);

if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
