'use strict';
// ============================================================
//  Leitura e escrita de arquivos MIDI (.mid)
// ============================================================
const MIDI = (() => {
  const PPQ = 480;

  const vlq = n => {
    const b = [n & 0x7f];
    while ((n >>= 7)) b.unshift((n & 0x7f) | 0x80);
    return b;
  };
  const u32 = n => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
  const text = (type, s) => {
    const b = [...new TextEncoder().encode(s)];
    return [0xff, type, ...vlq(b.length), ...b];
  };
  const chunk = events => {
    events.sort((a, b) => a.tick - b.tick || a.order - b.order);
    const bytes = [];
    let last = 0;
    for (const e of events) {
      bytes.push(...vlq(e.tick - last), ...e.data);
      last = e.tick;
    }
    bytes.push(0, 0xff, 0x2f, 0);
    return [0x4d, 0x54, 0x72, 0x6b, ...u32(bytes.length), ...bytes];
  };

  // tracks: [{name, drums, program, notes:[{t,d,n,v}] em tempos (batidas)}]
  // markers: [{t, text}] opcionais (ex.: nome dos acordes), gravados como marcadores na faixa de tempo
  function exportFile(bpm, tracks, markers = []) {
    const mpqn = Math.round(60e6 / bpm);
    const out = [];
    const tempo = chunk([
      { tick: 0, order: 0, data: text(0x03, 'VINNNI') },
      { tick: 0, order: 0, data: [0xff, 0x51, 0x03, (mpqn >> 16) & 255, (mpqn >> 8) & 255, mpqn & 255] },
      { tick: 0, order: 0, data: [0xff, 0x58, 0x04, 0x04, 0x02, 0x18, 0x08] },
      ...markers.map(m => ({ tick: Math.round(m.t * PPQ), order: 1, data: text(0x06, m.text) })),
    ]);
    const used = tracks.filter(t => t.notes.length);
    out.push(...[0x4d, 0x54, 0x68, 0x64], ...u32(6), 0, 1, 0, used.length + 1, PPQ >> 8, PPQ & 255, ...tempo);
    used.forEach((tr, i) => {
      const ch = tr.drums ? 9 : (i >= 9 ? i + 1 : i);
      const ev = [{ tick: 0, order: 0, data: text(0x03, tr.name) }];
      if (!tr.drums) ev.push({ tick: 0, order: 1, data: [0xc0 | ch, tr.program & 127] });
      for (const n of tr.notes) {
        const on = Math.round(n.t * PPQ), off = Math.max(on + 1, Math.round((n.t + n.d) * PPQ));
        const vel = Math.min(127, Math.max(1, Math.round(n.v * 127)));
        const note = Math.min(127, Math.max(0, n.n));
        ev.push({ tick: on, order: 3, data: [0x90 | ch, note, vel] });
        ev.push({ tick: off, order: 2, data: [0x80 | ch, note, 0] });
      }
      out.push(...chunk(ev));
    });
    return new Uint8Array(out);
  }

  // Devolve {bpm, groups:[{name, ch, program, notes:[{t,d,n,v}]}]}
  function parse(buffer) {
    const d = new DataView(buffer);
    let p = 0;
    const u8 = () => d.getUint8(p++);
    const tag = () => String.fromCharCode(u8(), u8(), u8(), u8());
    const len32 = () => { const v = d.getUint32(p); p += 4; return v; };
    const rvlq = () => { let v = 0, b; do { b = u8(); v = (v << 7) | (b & 0x7f); } while (b & 0x80); return v; };

    if (tag() !== 'MThd') throw new Error('Não é um arquivo MIDI');
    const hl = len32();
    const ntrk = d.getUint16(p + 2), div = d.getUint16(p + 4);
    p += hl;
    if (div & 0x8000) throw new Error('MIDI com tempo SMPTE não é suportado');

    let tempo = null;
    const groups = new Map();
    for (let ti = 0; ti < ntrk && p < d.byteLength; ti++) {
      const id = tag(), len = len32(), end = p + len;
      if (id !== 'MTrk') { p = end; continue; }
      let tick = 0, running = 0, name = '';
      const open = new Map(), program = {};
      while (p < end) {
        tick += rvlq();
        let st = d.getUint8(p);
        if (st < 0x80) {
          st = running;
        } else {
          p++;
          if (st < 0xf0) running = st;
        }
        if (st === 0xff) {
          const type = u8(), l = rvlq();
          if (type === 0x51 && tempo == null) tempo = (d.getUint8(p) << 16) | (d.getUint8(p + 1) << 8) | d.getUint8(p + 2);
          if (type === 0x03) name = new TextDecoder().decode(new Uint8Array(buffer, p, l));
          p += l;
        } else if (st === 0xf0 || st === 0xf7) {
          p += rvlq();
        } else {
          const hi = st & 0xf0, ch = st & 0x0f;
          const a = u8();
          const b = (hi === 0xc0 || hi === 0xd0) ? 0 : u8();
          if (hi === 0xc0) program[ch] = a;
          const key = ch * 128 + a;
          if (hi === 0x90 && b > 0) {
            if (!open.has(key)) open.set(key, []);
            open.get(key).push({ tick, vel: b });
          } else if (hi === 0x80 || (hi === 0x90 && b === 0)) {
            const st2 = open.get(key);
            if (st2 && st2.length) {
              const on = st2.shift();
              const gk = ti + ':' + ch;
              if (!groups.has(gk)) groups.set(gk, { name, ch, program: null, notes: [] });
              const g = groups.get(gk);
              g.name = name || g.name;
              if (program[ch] != null) g.program = program[ch];
              g.notes.push({ t: on.tick / div, d: Math.max(0.05, (tick - on.tick) / div), n: a, v: on.vel / 127 });
            }
          }
        }
      }
      p = end;
    }
    return { bpm: tempo ? Math.round(60e6 / tempo) : 120, groups: [...groups.values()] };
  }

  return { exportFile, parse };
})();
