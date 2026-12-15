'use strict';
// ============================================================
//  Harmonia do VINNNI: tons, progressões, cadências,
//  condução de vozes e arpejos (sem depender da interface)
// ============================================================
const HARM = (() => {
  // Os 12 tons na ordem do círculo das quintas (cada passo sobe uma quinta = 7 semitons)
  const CIRCLE = [0, 7, 2, 9, 4, 11, 6, 1, 8, 3, 10, 5];
  const SHARP = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];
  const FLAT = ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'G♭', 'G', 'A♭', 'A', 'B♭', 'B'];
  const PT_SHARP = ['Dó', 'Dó♯', 'Ré', 'Ré♯', 'Mi', 'Fá', 'Fá♯', 'Sol', 'Sol♯', 'Lá', 'Lá♯', 'Si'];
  const PT_FLAT = ['Dó', 'Ré♭', 'Ré', 'Mi♭', 'Mi', 'Fá', 'Sol♭', 'Sol', 'Lá♭', 'Lá', 'Si♭', 'Si'];

  // modo: escala usada para guiar, quanto ele "desloca" o tom maior equivalente (para escolher ♯ ou ♭) e o nome
  const MODOS = {
    maior: { escala: [0, 2, 4, 5, 7, 9, 11], rel: 0, nome: k => `${k} maior` },
    menor: { escala: [0, 2, 3, 5, 7, 8, 10], rel: 3, nome: k => `${k} menor` },
    dorico: { escala: [0, 2, 3, 5, 7, 9, 10], rel: 10, nome: k => `${k} dórico` },
    blues: { escala: [0, 3, 5, 6, 7, 10], rel: 0, nome: k => `blues em ${k}` },
  };

  // Progressões. Algarismo romano = grau da escala; maiúsculo = acorde maior, minúsculo = menor,
  // ° = diminuto, 7 = com sétima, M7 = sétima maior, b = um semitom abaixo (acorde "emprestado").
  const PROGS = [
    { nome: 'Pop', modo: 'maior', c: ['I', 'V', 'vi', 'IV'], dica: 'a progressão de milhares de músicas pop' },
    { nome: 'Pop triste', modo: 'maior', c: ['vi', 'IV', 'I', 'V'], dica: 'a mesma do Pop, começando no vi' },
    { nome: 'Anos 50', modo: 'maior', c: ['I', 'vi', 'IV', 'V'], dica: 'doo-wop, baladas antigas' },
    { nome: 'Cadência perfeita', modo: 'maior', c: ['I', 'IV', 'V7', 'I'], dica: 'tônica, subdominante, dominante, tônica' },
    { nome: 'Cadência plagal', modo: 'maior', c: ['I', 'V', 'IV', 'I'], dica: 'termina IV→I, o "Amém" das igrejas' },
    { nome: 'Jazz ii-V-I', modo: 'maior', c: ['ii7', 'V7', 'IM7', 'IM7'], dica: 'a cadência mais usada no jazz' },
    { nome: 'Círculo das quintas', modo: 'maior', c: ['I', 'IV', 'vii°', 'iii', 'vi', 'ii', 'V', 'I'], dica: 'cada acorde cai uma quinta' },
    { nome: 'Menor épica', modo: 'menor', c: ['i', 'bVI', 'bIII', 'bVII'], dica: 'trilhas de filme e de jogo' },
    { nome: 'Andaluza', modo: 'menor', c: ['i', 'bVII', 'bVI', 'V'], dica: 'flamenco: desce até o V' },
    { nome: 'Menor clássica', modo: 'menor', c: ['i', 'iv', 'V7', 'i'], dica: 'o V maior puxa forte de volta ao i' },
    { nome: 'Celta', modo: 'menor', c: ['i', 'iv7', 'bVI', 'bVII'], dica: 'em Ré: Dm Gm7 B♭ C (a da EnchiMusic)' },
    { nome: 'Dórico', modo: 'dorico', c: ['i7', 'IV7'], dica: 'modal: dois acordes, som de groove' },
    { nome: 'Blues de 12', modo: 'blues', c: ['I7', 'I7', 'I7', 'I7', 'IV7', 'IV7', 'I7', 'I7', 'V7', 'IV7', 'I7', 'V7'], dica: '12 compassos clássicos' },
  ];

  const DURS = [['2 tempos', 2], ['1 compasso', 4], ['2 compassos', 8]];
  const ACOMP = ['Nada', 'Acordes', 'Arpejo', 'Baixo'];
  const ROMAN = { I: 0, II: 2, III: 4, IV: 5, V: 7, VI: 9, VII: 11 };

  function parse(tok) {
    const m = /^([b#]?)(VII|VI|IV|V|III|II|I|vii|vi|iv|v|iii|ii|i)(°|ø)?(M7|7)?$/.exec(tok);
    if (!m) throw new Error('acorde inválido: ' + tok);
    const up = m[2].toUpperCase();
    const deg = (ROMAN[up] + (m[1] === 'b' ? -1 : m[1] === '#' ? 1 : 0) + 12) % 12;
    const q = m[3] ? 'dim' : m[2] === up ? 'maj' : 'min';
    let ints = q === 'maj' ? [0, 4, 7] : q === 'min' ? [0, 3, 7] : [0, 3, 6];
    if (m[4] === 'M7') ints = ints.concat(11);
    else if (m[4] === '7') ints = ints.concat(m[3] === '°' ? 9 : 10);
    const rom = (m[1] === 'b' ? '♭' : m[1] === '#' ? '♯' : '') + m[2] + (m[3] || '') + (m[4] || '');
    return { tok, deg, q, ints, sev: m[4] || '', dimSym: m[3] || '', rom };
  }
  PROGS.forEach(p => { p.acordes = p.c.map(parse); });

  const flats = (key, modo) => [5, 10, 3, 8, 1].includes((key + MODOS[modo].rel) % 12);
  const keyName = (key, modo) => MODOS[modo].nome((flats(key, modo) ? PT_FLAT : PT_SHARP)[key]);
  const keyShort = (key, modo) => (flats(key, modo) ? FLAT : SHARP)[key] + (modo === 'menor' || modo === 'dorico' ? 'm' : '');

  function chordName(key, modo, ch) {
    const root = (flats(key, modo) ? FLAT : SHARP)[(key + ch.deg) % 12];
    let suf = ch.q === 'min' ? 'm' : '';
    if (ch.q === 'dim') suf = ch.sev === '7' ? (ch.dimSym === '°' ? '°7' : 'm7(♭5)') : '°';
    else if (ch.sev === 'M7') suf += 'maj7';
    else if (ch.sev === '7') suf += '7';
    return root + suf;
  }
  const chordPCs = (key, ch) => ch.ints.map(i => (key + ch.deg + i) % 12);

  // Função harmônica: tônica (repouso), subdominante (afasta), dominante (tensão que pede volta)
  function funcao(ch) {
    if ([7, 11].includes(ch.deg)) return { sigla: 'D', nome: 'dominante — tensão' };
    if ([2, 5, 8, 10].includes(ch.deg)) return { sigla: 'S', nome: 'subdominante — movimento' };
    return { sigla: 'T', nome: 'tônica — repouso' };
  }

  // Nome da cadência formada pela passagem do acorde i para o seguinte
  function cadencia(prog, i) {
    const a = prog.acordes, cur = a[i], nxt = a[(i + 1) % a.length];
    const seta = `${cur.rom}→${nxt.rom}`;
    if (cur.deg === nxt.deg) return null;
    if (nxt.deg === 0) {
      if (cur.deg === 7 && cur.q === 'maj') return `cadência perfeita (${seta})`;
      if (cur.deg === 11) return `cadência perfeita (${seta})`;
      if (cur.deg === 5) return `cadência plagal (${seta})`;
      if (cur.deg === 7 || cur.deg === 10) return `cadência modal (${seta})`;
      return `volta à tônica (${seta})`;
    }
    if (cur.deg === 7 && cur.q === 'maj' && (nxt.deg === 9 || nxt.deg === 8)) return `cadência de engano (${seta})`;
    if (nxt.deg === 7 && i + 1 === a.length - 1) return `meia cadência (para no ${nxt.rom})`;
    if (cur.deg === 2 && nxt.deg === 7) return `preparação ii→V (${seta})`;
    if ((cur.deg - nxt.deg + 12) % 12 === 7) return `desce uma quinta (${seta})`;
    return null;
  }

  // Para o teclado: cada classe de nota (0–11) vira 'root', 'chord', 'scale' ou 'out'
  function guide(key, modo, ch) {
    const pcs = chordPCs(key, ch), root = (key + ch.deg) % 12;
    const esc = MODOS[modo].escala.map(i => (key + i) % 12);
    return [...Array(12)].map((_, pc) => pc === root ? 'root' : pcs.includes(pc) ? 'chord' : esc.includes(pc) ? 'scale' : 'out');
  }

  // ---- condução de vozes: escolhe a inversão que mexe menos as vozes em relação ao acorde anterior ----
  const LO = 53, HI = 72; // F3 a C5: região confortável para acordes
  function voicings(pcs) {
    const out = [];
    for (let inv = 0; inv < pcs.length; inv++) {
      const order = pcs.slice(inv).concat(pcs.slice(0, inv));
      for (let base = LO; base < LO + 12; base++) {
        if (base % 12 !== order[0]) continue;
        const v = [base];
        for (let j = 1; j < order.length; j++) {
          let n = v[j - 1] + 1;
          while (n % 12 !== order[j]) n++;
          v.push(n);
        }
        if (v[v.length - 1] <= HI) out.push(v);
      }
    }
    return out;
  }
  const dist = (a, b) => a.reduce((s, n) => s + Math.min(...b.map(m => Math.abs(n - m))), 0)
    + b.reduce((s, n) => s + Math.min(...a.map(m => Math.abs(n - m))), 0);
  function leadVoices(key, prog) {
    const res = [];
    let prev = null;
    // duas passadas: a 2ª começa do último acorde, assim a volta do loop também fica suave
    for (let pass = 0; pass < 2; pass++) {
      prog.acordes.forEach((ch, i) => {
        const cands = voicings(chordPCs(key, ch));
        const score = v => prev ? dist(v, prev) : Math.abs(v.reduce((s, n) => s + n, 0) / v.length - 62);
        const best = cands.reduce((b, v) => score(v) < score(b) ? v : b, cands[0]);
        res[i] = best;
        prev = best;
      });
    }
    return res;
  }

  // Notas do acompanhamento ao longo do loop. p = índice do timbre em PRESETS.
  // estilo: 1 acordes, 2 arpejo, 3 baixo
  function accompany(h, loopBeats) {
    const prog = PROGS[h.prog], dur = DURS[h.dur][1], st = h.acomp;
    if (!st) return [];
    const vs = leadVoices(h.key, prog);
    const notes = [];
    for (let t0 = 0, i = 0; t0 < loopBeats - 1e-6; t0 += dur, i++) {
      const ci = i % prog.acordes.length, ch = prog.acordes[ci], v = vs[ci];
      const d = Math.min(dur, loopBeats - t0);
      const root = (h.key + ch.deg) % 12, bass = 36 + root;
      if (st === 1) {
        v.forEach(n => notes.push({ t: t0, d: d * 0.96, n, v: 0.42, p: 0 }));
        notes.push({ t: t0, d: d * 0.9, n: bass, v: 0.55, p: 2 });
      } else if (st === 2) {
        const up = v.concat(v[0] + 12), seq = up.concat(up.slice(1, -1).reverse());
        for (let k = 0; k * 0.5 < d - 1e-6; k++) notes.push({ t: t0 + k * 0.5, d: 0.9, n: seq[k % seq.length], v: k % 2 ? 0.38 : 0.5, p: 6 });
        notes.push({ t: t0, d: d * 0.9, n: bass, v: 0.5, p: 2 });
      } else {
        // baixo: fundamental nos tempos fortes, quinta nos fracos
        const fifth = bass + 7 + (ch.q === 'dim' ? -1 : 0);
        for (let k = 0; k < d - 1e-6; k++) notes.push({ t: t0 + k, d: 0.8, n: k % 2 ? fifth : bass, v: k % 2 ? 0.5 : 0.65, p: 2 });
      }
    }
    return notes;
  }

  return { CIRCLE, SHARP, FLAT, MODOS, PROGS, DURS, ACOMP, keyName, keyShort, chordName, chordPCs, funcao, cadencia, guide, accompany, flats };
})();
