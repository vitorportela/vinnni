'use strict';
// ============================================================
//  Músicas prontas do modo MÚSICAS (todas de domínio público)
//
//  Melodia: "NOTA:duração" separadas por espaço, duração em tempos (1 = semínima, padrão 1).
//    E4 = Mi da 4ª oitava, D#5 = Ré sustenido, Bb3 = Si bemol, "-:1" = pausa de 1 tempo. "|" só separa compassos.
//  Acordes: "ACORDE:duração" (C, Am, G7, Dm7, Bdim...), "-" = sem acorde.
// ============================================================
const SONGS = [
  {
    nome: 'Escala de Dó (exercício)', curto: 'Escala de Dó', bpm: 90, bar: 4,
    mel: 'C4 D4 E4 F4 | G4 A4 B4 C5 | C5 B4 A4 G4 | F4 E4 D4 C4 | C4 E4 G4 C5 | G4 E4 C4:2',
    acordes: 'C:4 G:2 C:2 C:2 G:2 G:2 C:2 C:4 C:4',
  },
  {
    nome: 'Brilha, Brilha Estrelinha', curto: 'Brilha Estrela', bpm: 100, bar: 4,
    mel: 'C4 C4 G4 G4 | A4 A4 G4:2 | F4 F4 E4 E4 | D4 D4 C4:2 |' +
         'G4 G4 F4 F4 | E4 E4 D4:2 | G4 G4 F4 F4 | E4 E4 D4:2 |' +
         'C4 C4 G4 G4 | A4 A4 G4:2 | F4 F4 E4 E4 | D4 D4 C4:2',
    acordes: 'C:4 F:2 C:2 F:2 C:2 G:2 C:2 C:2 F:2 C:2 G:2 C:2 F:2 C:2 G:2 C:4 F:2 C:2 F:2 C:2 G:2 C:2',
  },
  {
    nome: 'Frei Martinho (Frère Jacques)', curto: 'Frei Martinho', bpm: 110, bar: 4,
    mel: 'C4 D4 E4 C4 | C4 D4 E4 C4 | E4 F4 G4:2 | E4 F4 G4:2 |' +
         'G4:.5 A4:.5 G4:.5 F4:.5 E4 C4 | G4:.5 A4:.5 G4:.5 F4:.5 E4 C4 | C4 G3 C4:2 | C4 G3 C4:2',
    acordes: 'C:24 C:1 G:1 C:2 C:1 G:1 C:2',
  },
  {
    nome: 'Ode à Alegria (Beethoven)', curto: 'Ode Alegria', bpm: 112, bar: 4,
    mel: 'E4 E4 F4 G4 | G4 F4 E4 D4 | C4 C4 D4 E4 | E4:1.5 D4:.5 D4:2 |' +
         'E4 E4 F4 G4 | G4 F4 E4 D4 | C4 C4 D4 E4 | D4:1.5 C4:.5 C4:2 |' +
         'D4 D4 E4 C4 | D4 E4:.5 F4:.5 E4 C4 | D4 E4:.5 F4:.5 E4 D4 | C4 D4 G3:2 |' +
         'E4 E4 F4 G4 | G4 F4 E4 D4 | C4 C4 D4 E4 | D4:1.5 C4:.5 C4:2',
    acordes: 'C:4 G:4 C:4 G:4 C:4 G:4 C:4 G:2 C:2 G:2 C:2 G:2 C:2 G:2 C:2 C:2 G:2 C:4 G:4 C:4 G:2 C:2',
  },
  {
    nome: 'Parabéns pra Você', curto: 'Parabéns', bpm: 96, bar: 3,
    mel: 'G4:.75 G4:.25 | A4 G4 C5 | B4:2 G4:.75 G4:.25 | A4 G4 D5 | C5:2 G4:.75 G4:.25 |' +
         'G5 E5 C5 | B4 A4 F5:.75 F5:.25 | E5 C5 D5 | C5:3',
    acordes: '-:1 C:3 G:3 G:3 C:3 C:3 F:3 C:2 G:1 C:3',
  },
  {
    nome: 'Jingle Bells (refrão)', curto: 'Jingle Bells', bpm: 120, bar: 4,
    mel: 'E4 E4 E4:2 | E4 E4 E4:2 | E4 G4 C4:1.5 D4:.5 | E4:4 |' +
         'F4 F4 F4:1.5 F4:.5 | F4 E4 E4 E4:.5 E4:.5 | E4 D4 D4 E4 | D4:2 G4:2 |' +
         'E4 E4 E4:2 | E4 E4 E4:2 | E4 G4 C4:1.5 D4:.5 | E4:4 |' +
         'F4 F4 F4 F4 | F4 E4 E4 E4:.5 E4:.5 | G4 G4 F4 D4 | C4:4',
    acordes: 'C:16 F:4 C:4 D7:4 G:4 C:16 F:4 C:4 G7:4 C:4',
  },
  {
    nome: 'Noite Feliz', curto: 'Noite Feliz', bpm: 84, bar: 3,
    mel: 'G4:1.5 A4:.5 G4 | E4:3 | G4:1.5 A4:.5 G4 | E4:3 | D5:2 D5 | B4:3 | C5:2 C5 | G4:3 |' +
         'A4:2 A4 | C5:1.5 B4:.5 A4 | G4:1.5 A4:.5 G4 | E4:3 | A4:2 A4 | C5:1.5 B4:.5 A4 | G4:1.5 A4:.5 G4 | E4:3 |' +
         'D5:2 D5 | F5:1.5 D5:.5 B4 | C5:3 | E5:3 | C5 G4 E4 | G4:1.5 F4:.5 D4 | C4:3',
    acordes: 'C:12 G:6 C:6 F:6 C:6 F:6 C:6 G:3 G7:3 C:9 G7:3 C:3',
  },
  {
    nome: 'Für Elise (Beethoven, início)', curto: 'Für Elise', bpm: 126, bar: 3,
    mel: 'E5:.5 D#5:.5 | E5:.5 D#5:.5 E5:.5 B4:.5 D5:.5 C5:.5 | A4 -:.5 C4:.5 E4:.5 A4:.5 | B4 -:.5 E4:.5 G#4:.5 B4:.5 |' +
         'C5 -:.5 E4:.5 E5:.5 D#5:.5 | E5:.5 D#5:.5 E5:.5 B4:.5 D5:.5 C5:.5 | A4 -:.5 C4:.5 E4:.5 A4:.5 | B4 -:.5 E4:.5 C5:.5 B4:.5 | A4:3',
    acordes: '-:4 Am:3 E:3 Am:3 -:3 Am:3 E:3 Am:3',
  },
  {
    nome: 'Cânone (Pachelbel)', curto: 'Cânone', bpm: 72, bar: 4,
    mel: 'E5:2 D5:2 | C5:2 B4:2 | A4:2 G4:2 | A4:2 B4:2 |' +
         'C5 E5 G5 F5 | E5 C5 E5 D5 | C5 A4 C5 G4 | F4 A4 G4 F4 | E4:4',
    acordes: 'C:2 G:2 Am:2 Em:2 F:2 C:2 F:2 G:2 C:2 G:2 Am:2 Em:2 F:2 C:2 F:2 G:2 C:4',
  },
];

const SONG_LIB = (() => {
  const PC = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  const PRESET_ACORDE = 0, PRESET_BAIXO = 2; // Piano Elétrico e Baixo (ver PRESETS)

  function noteNum(s) {
    const m = /^([A-G])([#b]?)(-?\d)$/.exec(s);
    if (!m) throw new Error('nota inválida: ' + s);
    return 12 * (+m[3] + 1) + PC[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0);
  }
  function parseMel(txt) {
    const notes = [];
    let t = 0;
    for (const tok of txt.split(/[\s|]+/).filter(Boolean)) {
      const [n, d] = tok.split(':');
      const dur = d ? parseFloat(d) : 1;
      if (n !== '-') notes.push({ t, d: dur * 0.95, n: noteNum(n), v: 0.8 });
      t += dur;
    }
    return notes;
  }
  function chordPcs(sym) {
    const m = /^([A-G])([#b]?)(m|dim)?(7)?$/.exec(sym);
    if (!m) throw new Error('acorde inválido: ' + sym);
    const root = (PC[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0) + 12) % 12;
    let ints = m[3] === 'm' ? [0, 3, 7] : m[3] === 'dim' ? [0, 3, 6] : [0, 4, 7];
    if (m[4]) ints = ints.concat(m[3] === 'dim' ? 9 : 10);
    return { root, pcs: ints.map(i => (root + i) % 12) };
  }
  // acompanhamento simples: baixo na fundamental + acorde fechado entre Fá3 e Mi4
  function parseChords(txt) {
    const out = [];
    let t = 0;
    for (const tok of txt.split(/\s+/).filter(Boolean)) {
      const [c, d] = tok.split(':');
      const dur = d ? parseFloat(d) : 4;
      if (c !== '-') {
        const { root, pcs } = chordPcs(c);
        out.push({ t, d: dur * 0.98, n: 40 + ((root - 4 + 12) % 12), v: 0.55, p: PRESET_BAIXO });
        pcs.forEach(pc => out.push({ t, d: dur * 0.98, n: 53 + ((pc - 5 + 12) % 12), v: 0.32, p: PRESET_ACORDE }));
      }
      t += dur;
    }
    return out;
  }
  function finish(s) {
    s.melody.sort((a, b) => a.t - b.t);
    s.backing.sort((a, b) => a.t - b.t);
    s.end = Math.max(0, ...s.melody.map(n => n.t + n.d), ...s.backing.map(n => n.t + n.d));
    s.lo = Math.min(...s.melody.map(n => n.n));
    s.hi = Math.max(...s.melody.map(n => n.n));
    return s;
  }
  const build = def => finish({
    nome: def.nome, curto: def.curto || def.nome, bpm: def.bpm, bar: def.bar || 4,
    melody: parseMel(def.mel), backing: def.acordes ? parseChords(def.acordes) : [],
  });
  return { build, finish, noteNum };
})();
