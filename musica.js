'use strict';
// ============================================================
//  VINNNI — modo MÚSICAS: aprender a tocar músicas prontas
//  (carregado antes do app.js; só usa as coisas do app.js quando é chamado)
//
//  Ouvir:    a música toca sozinha e o teclado mostra as notas
//  Esperar:  a música para em cada nota até você tocar a tecla certa
//  No tempo: a música segue no ritmo e conta quantas notas você acertou
// ============================================================
const LS_SONG = 'vinnni.musica';
const SONG_MODOS = ['Ouvir', 'Esperar', 'No tempo'];
const PT_NOTE = ['Dó', 'Dó♯', 'Ré', 'Ré♯', 'Mi', 'Fá', 'Fá♯', 'Sol', 'Sol♯', 'Lá', 'Lá♯', 'Si'];
const NEXT_COLOR = '#4c8dff';

const S = Object.assign({ idx: 1, modo: 1, speed: 1, fundo: 0.6 },
  (() => { try { return JSON.parse(localStorage.getItem(LS_SONG)) || {}; } catch (e) { return {}; } })());
S.list = SONGS.map(SONG_LIB.build);
S.extra = [];            // músicas abertas de arquivos MIDI (uma por parte)
S.playing = false;
S.done = null;           // texto do resultado da última vez
S.groups = [];           // notas da melodia agrupadas por tempo (acordes = várias notas juntas)
S.voices = [];

const songList = () => S.list.concat(S.extra);
const curSong = () => songList()[S.idx] || songList()[0];
function saveSongCfg() {
  try {
    localStorage.setItem(LS_SONG, JSON.stringify({ idx: S.idx < S.list.length ? S.idx : 0, modo: S.modo, speed: S.speed, fundo: S.fundo }));
  } catch (e) { /* ignora */ }
}

// ---------------- relógio da música ----------------
const sBpm = () => curSong().bpm * S.speed;
function sNow() {
  if (S.hold != null) return S.hold;
  return S.beat0 + (ctx.currentTime - S.time0) * sBpm() / 60;
}
const sTime = b => S.time0 + (b - S.beat0) * 60 / sBpm();
const tolBeats = () => Math.max(0.2, 0.17 * sBpm() / 60);   // folga para acertar "no tempo"

function groupMelody(notes) {
  const out = [];
  for (const n of notes) {
    const last = out[out.length - 1];
    if (last && Math.abs(last.t - n.t) < 0.04) last.notes.push(n);
    else out.push({ t: n.t, notes: [n], got: new Set(), state: 'pend' });
  }
  out.forEach(gr => { gr.need = new Set(gr.notes.map(n => n.n)).size; });
  return out;
}

// prepara a música escolhida: grupos de notas e oitava do teclado
function songReset() {
  const s = curSong();
  S.groups = groupMelody(s.melody);
  S.next = 0; S.hits = 0; S.miss = 0; S.wrong = 0; S.hold = null;
  // escolhe a oitava em que mais notas da melodia cabem nas 24 teclas
  let best = octave, bestN = -1;
  for (let o = 1; o <= 6; o++) {
    const b = 12 * (o + 1), c = s.melody.filter(n => n.n >= b && n.n < b + 24).length;
    if (c > bestN || (c === bestN && Math.abs(o - 4) < Math.abs(best - 4))) { best = o; bestN = c; }
  }
  if (best !== octave) { releaseAll(); octave = best; renderKeyLabels(); }
  if (bestN < s.melody.length) say('Algumas notas ficam fora do teclado', 3000);
}
function selectSong(i) {
  songStop();
  S.idx = i;
  S.done = null;
  songReset();
  saveSongCfg();
}

function songStart() {
  ensureAudio();
  stopTransport();
  releaseAll();
  songStop();
  songReset();
  const s = curSong();
  S.done = null;
  S.playing = true;
  S.beat0 = -s.bar;                         // um compasso de contagem
  S.time0 = ctx.currentTime + 0.1;
  S.sched = -s.bar;
  S.bi = 0; S.mi = 0;                       // próximas notas do fundo e da melodia a agendar
  clearInterval(S.timer);
  S.timer = setInterval(songTick, 25);
  songTick();
  updateButtons();
}
function songStop() {
  if (!S.playing) return;
  S.playing = false;
  clearInterval(S.timer);
  S.voices.forEach(v => v.kill());
  S.voices = [];
  if (typeof updateButtons === 'function' && btnEls.play) updateButtons();
}
function songToggle() { if (S.playing) songStop(); else songStart(); }

function songTick() {
  const s = curSong();
  let now = sNow();
  const pend = S.groups[S.next];
  // Esperar: a música congela na próxima nota até ela ser tocada
  if (S.modo === 1 && pend && S.hold == null && now >= pend.t) { S.hold = pend.t; now = pend.t; }
  let to = S.hold != null ? S.hold : now + 0.12 * sBpm() / 60;
  if (S.modo === 1 && pend) to = Math.min(to, pend.t);
  const from = S.sched;
  if (to > from) {
    for (let b = Math.ceil(from); b < to && b < 0; b++) eng.click(sTime(b), (b + s.bar) % s.bar === 0, 0.6);
    while (S.bi < s.backing.length && s.backing[S.bi].t < to) {
      const n = s.backing[S.bi++];
      if (n.t >= from - 1e-9) songPlay(n, 4);
    }
    while (S.mi < s.melody.length && s.melody[S.mi].t < to) {
      const n = s.melody[S.mi++];
      if (S.modo === 0 && n.t >= from - 1e-9) songPlay(n, sel, true);
    }
    S.sched = to;
  }
  if (S.modo === 0) {
    while (S.groups[S.next] && S.groups[S.next].t <= now) S.groups[S.next++].state = 'demo';
  } else if (S.modo === 2) {
    const tol = tolBeats();
    while (S.groups[S.next] && S.groups[S.next].t + tol < now) {
      const gr = S.groups[S.next++];
      if (gr.state === 'pend') { gr.state = 'miss'; S.miss++; }
    }
  }
  if (S.voices.length > 200) S.voices = S.voices.filter(v => v.end > ctx.currentTime);
  if (S.next >= S.groups.length && now > s.end + 0.5) songFinish();
}
function songPlay(n, bus, light) {
  const t = Math.max(sTime(n.t), ctx.currentTime), tEnd = Math.max(t + 0.05, sTime(n.t + n.d));
  let v;
  if (n.drum != null) v = eng.playDrum(4, drumInst(), n.drum, n.v, t);
  else if (bus === 4) v = eng.playSynth(4, PRESETS[n.p], n.n, n.v, t);
  else v = isDrums() ? eng.playSynth(bus, PRESETS[0], n.n, n.v, t) : play(bus, n.n, n.v, t);
  v.release(tEnd);
  v.end = tEnd + 6;
  S.voices.push(v);
  if (light) flashKey(n.n, t, tEnd);
}
function flashKey(midi, t, tEnd) {
  setTimeout(() => {
    const el = keyEls[midi - baseMidi()];
    if (!el) return;
    el.classList.add('on');
    setTimeout(() => { if (live[midi - baseMidi()] == null) el.classList.remove('on'); }, Math.max(80, (tEnd - t) * 1000 - 30));
  }, Math.max(0, (t - ctx.currentTime) * 1000));
}
function songFinish() {
  songStop();
  const tot = S.groups.length;
  if (S.modo === 0) S.done = 'Fim! Agora tente no modo Esperar';
  else if (S.modo === 1) S.done = S.wrong ? `Fim! ${tot} notas, ${S.wrong} tecla${S.wrong > 1 ? 's' : ''} errada${S.wrong > 1 ? 's' : ''}` : `Perfeito! ${tot} notas sem errar`;
  else S.done = `Acertou ${S.hits} de ${tot} (${Math.round(S.hits / Math.max(1, tot) * 100)}%)`;
  say(S.done, 4000);
}
function setSongSpeed(v) {
  if (S.playing && S.hold == null) { S.beat0 = sNow(); S.time0 = ctx.currentTime; }
  S.speed = v;
  saveSongCfg();
}

// tecla tocada pelo usuário no modo MÚSICAS
function songInput(midi) {
  if (!S.playing || S.modo === 0) return;
  const now = sNow();
  if (now < -0.5) return;
  let gr = null;
  if (S.modo === 1) {
    gr = S.groups[S.next];
    if (!gr || gr.t - now > 2) return;            // muito antes: ignora
  } else {
    const tol = tolBeats();
    for (let i = S.next; i < S.groups.length && S.groups[i].t <= now + tol; i++) {
      const c = S.groups[i];
      if (c.state === 'pend' && Math.abs(c.t - now) <= tol && c.notes.some(n => n.n === midi) && !c.got.has(midi)) { gr = c; break; }
    }
  }
  if (!gr || !gr.notes.some(n => n.n === midi)) { S.wrong++; badKey(midi); return; }
  gr.got.add(midi);
  if (gr.got.size < gr.need) return;
  gr.state = 'hit';
  S.hits++;
  if (S.modo === 1) {
    S.next++;
    if (S.hold != null) { S.beat0 = S.hold; S.time0 = ctx.currentTime; S.hold = null; }
  }
}
function badKey(midi) {
  const el = keyEls[midi - baseMidi()];
  if (!el) return;
  el.classList.add('g-bad');
  setTimeout(() => el.classList.remove('g-bad'), 260);
}

// acende a próxima nota (azul) e a seguinte (azul claro)
let songSig = '';
function songLights() {
  let next = [], soon = [];
  if (mode === 'musica' && S.groups.length) {
    let i = S.next;
    if (S.modo === 2 && S.playing) {
      const tol = tolBeats(), now = sNow();
      while (S.groups[i] && (S.groups[i].state !== 'pend' || S.groups[i].t + tol < now)) i++;
    }
    if (S.groups[i]) next = S.groups[i].notes.map(n => n.n);
    if (S.groups[i + 1]) soon = S.groups[i + 1].notes.map(n => n.n);
  }
  const base = baseMidi(), sig = base + ':' + next + ':' + soon;
  if (sig === songSig) return;
  songSig = sig;
  keyEls.forEach((el, k) => {
    const m = base + k;
    el.classList.toggle('g-next', next.includes(m));
    el.classList.toggle('g-soon', !next.includes(m) && soon.includes(m));
  });
}

function enterSongMode() {
  stopTransport();
  releaseAll();
  if (isDrums()) {
    const i = proj.tracks.findIndex(t => t.inst.kind !== 'drums');
    if (i >= 0) sel = i;
  }
  mode = 'musica';
  songReset();
  changed();
  renderKeyLabels();
  say('Escolha a música no 1º botão e aperte ▶', 3500);
}
function leaveSongMode() {
  songStop();
  S.groups.forEach(gr => { gr.state = 'pend'; gr.got.clear(); });
  S.next = 0;
}

// abre um MIDI para aprender: cada parte com notas vira uma opção na lista (as outras partes tocam no fundo)
function loadSongMidi(m, fileName) {
  const parts = m.groups.filter(gr => gr.notes.length && !/^Harmonia/.test(gr.name || ''));
  const melodic = parts.filter(gr => gr.ch !== 9);
  if (!melodic.length) throw new Error('O MIDI não tem notas para tocar');
  const base = fileName.replace(/\.midi?$/i, '');
  const toBack = gr => gr.notes.map(n => {
    if (gr.ch === 9) {
      const di = GM_DRUM.indexOf(n.n);
      return { t: n.t, d: n.d, v: n.v * 0.8, drum: di >= 0 ? di : n.n <= 36 ? 0 : n.n <= 40 ? 2 : 4 };
    }
    return { t: n.t, d: n.d, n: n.n, v: n.v * 0.7, p: presetFromProgram(gr.program) };
  });
  // parte mais aguda primeiro (normalmente é a melodia)
  const avg = gr => gr.notes.reduce((a, n) => a + n.n, 0) / gr.notes.length;
  melodic.sort((a, b) => avg(b) - avg(a));
  S.extra = melodic.map((gr, i) => SONG_LIB.finish({
    nome: base + (melodic.length > 1 ? ` — parte ${i + 1}` + (gr.name ? ` (${gr.name})` : '') : ''),
    curto: base.slice(0, 10) + (melodic.length > 1 ? ' ' + (i + 1) : ''),
    bpm: m.bpm, bar: 4,
    melody: gr.notes.map(n => ({ t: n.t, d: n.d, n: n.n, v: n.v })),
    backing: parts.filter(o => o !== gr).flatMap(toBack),
  }));
  selectSong(S.list.length);
  changed();
}

// ---------------- tela ----------------
function songNoteLabel(n) {
  const k = n - baseMidi();
  if (!TOUCH && k >= 0 && k < 24 && keyMap[k]) return keyMap[k].label;
  return PT_NOTE[n % 12];
}
function drawSong(x0, y0, bw, bh, fs, mono) {
  const s = curSong(), groups = S.groups;
  const now = S.playing ? sNow() : (groups[S.next] ? groups[S.next].t - 0.5 : 0);
  const span = Math.max(6, s.bar * 2.5), hitX = x0 + bw * 0.14, ppb = (bw - (hitX - x0)) / span;
  const X = b => hitX + (b - now) * ppb;
  const lo = s.lo, hi = s.hi, nh = Math.max(fs + 2, Math.min(fs * 1.6, bh / 4.5));
  const Y = n => y0 + (1 - (n - lo) / Math.max(1, hi - lo)) * (bh - nh);
  // linhas de compasso
  for (let b = Math.ceil((now - 2) / s.bar) * s.bar; b < now + span; b += s.bar) {
    if (X(b) < x0) continue;
    g.fillStyle = '#24242a';
    g.fillRect(X(b), y0, 1, bh);
  }
  const nextGr = groups[S.next];
  g.font = mono(Math.max(8, Math.round(nh - 4)));
  g.textBaseline = 'middle';
  g.textAlign = 'left';
  for (const gr of groups) {
    if (gr.t > now + span) break;
    for (const n of gr.notes) {
      const xa = X(n.t), xb = X(n.t + n.d);
      if (xb < x0) continue;
      const xs = Math.max(x0, xa), w = Math.max(3, xb - xs - 2), y = Y(n.n);
      g.fillStyle = gr.state === 'hit' ? HARM_COLOR : gr.state === 'miss' ? '#6b2e22'
        : gr.state === 'demo' ? '#555' : gr === nextGr ? NEXT_COLOR : '#d9d8d4';
      g.beginPath();
      g.roundRect ? g.roundRect(xs, y, w, nh, 3) : g.rect(xs, y, w, nh);
      g.fill();
      if (w > nh * 1.3 && xa >= x0) {
        g.fillStyle = gr.state === 'miss' ? '#bbb' : '#111';
        g.fillText(songNoteLabel(n.n), xs + 3, y + nh / 2 + 1, w - 4);
      }
    }
  }
  // linha onde a nota deve ser tocada
  g.fillStyle = S.hold != null ? NEXT_COLOR : '#e4572e';
  g.fillRect(hitX - 1, y0 - 2, 2, bh + 4);
  g.textBaseline = 'top';
  if (!S.playing) {
    const msg = S.done || 'aperte ▶ para começar';
    g.font = mono(fs);
    const tw = Math.min(bw, g.measureText(msg).width + 16);
    g.fillStyle = 'rgba(13,13,15,.85)';
    g.fillRect(x0 + bw / 2 - tw / 2, y0 + bh / 2 - fs, tw, fs * 2);
    g.fillStyle = S.done ? HARM_COLOR : '#eee';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(msg, x0 + bw / 2, y0 + bh / 2, tw - 8);
    g.textAlign = 'left';
    g.textBaseline = 'top';
  } else if (S.hold != null && nextGr) {
    g.font = mono(fs - 1);
    g.fillStyle = NEXT_COLOR;
    g.textAlign = 'right';
    g.fillText('toque ' + nextGr.notes.map(n => PT_NOTE[n.n % 12]).join(' + '), x0 + bw, y0);
    g.textAlign = 'left';
  }
}
function songFooter() {
  const s = curSong();
  const left = `${SONG_MODOS[S.modo].toUpperCase()} · ${Math.round(S.speed * 100)}%` +
    (S.modo ? ` · ✓${S.hits} ✗${S.miss + S.wrong}` : '');
  let right = '■';
  if (S.playing) {
    const b = sNow();
    right = b < 0 ? 'conta ' + Math.ceil(-b) : `${S.hold != null ? '⏸' : '▶'} ${Math.floor(b / s.bar) + 1}/${Math.ceil(s.end / s.bar)}`;
  }
  return [left, right];
}
