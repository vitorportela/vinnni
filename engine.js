'use strict';
// ============================================================
//  Motor de som do VINNNI (Web Audio puro, sem bibliotecas)
// ============================================================

// Timbres de sintetizador. Campos:
//  w1/w2: forma de onda dos osciladores ('sine','triangle','square','sawtooth' ou 'fm' no w1)
//  mix2: volume do oscilador 2 | oct2: oitava do osc 2 | det: desafinação do osc 2 (cents)
//  fmR/fmI/fmDec: razão, intensidade e queda da modulação FM (sons de sino / piano elétrico)
//  noise: sopro (ruído) | cut/q/env: filtro (brilho, ressonância, quanto o filtro "abre" no ataque)
//  a/d/s/r: envelope (ataque, queda, sustentação, soltura) | vib: vibrato em cents
//  gm: instrumento General MIDI equivalente (usado ao exportar .mid)
const PRESETS = [
  { nome: 'Piano Elétrico', gm: 4,  w1: 'fm', fmR: 1, fmI: 2.2, fmDec: 0.9, w2: 'sine', mix2: .35, oct2: 0, det: 3, cut: 6000, q: .7, env: .15, a: .004, d: 1.3, s: .25, r: .45, vib: 0 },
  { nome: 'Pad Celeste',    gm: 88, w1: 'sawtooth', w2: 'sawtooth', mix2: 1, oct2: 0, det: 14, cut: 1600, q: 2, env: .35, a: .9, d: 1.2, s: .8, r: 2, vib: 5 },
  { nome: 'Baixo',          gm: 38, w1: 'sawtooth', w2: 'square', mix2: .8, oct2: -1, det: 0, cut: 650, q: 7, env: .6, a: .004, d: .35, s: .5, r: .15, vib: 0 },
  { nome: 'Lead',           gm: 81, w1: 'square', w2: 'sawtooth', mix2: .7, oct2: 0, det: 8, cut: 2800, q: 4, env: .5, a: .01, d: .25, s: .7, r: .25, vib: 10 },
  { nome: 'Flauta',         gm: 73, w1: 'sine', w2: 'triangle', mix2: .18, oct2: 1, det: 0, noise: .12, cut: 3500, q: .7, env: .1, a: .07, d: .25, s: .85, r: .22, vib: 14 },
  { nome: 'Sino',           gm: 14, w1: 'fm', fmR: 3.5, fmI: 4, fmDec: 1.6, cut: 9000, q: .5, env: 0, a: .002, d: 2.8, s: 0, r: 1.8, vib: 0 },
  { nome: 'Harpa',          gm: 46, w1: 'triangle', w2: 'sine', mix2: .3, oct2: 1, cut: 4500, q: 1, env: .7, a: .002, d: 1, s: 0, r: .7, vib: 0 },
  { nome: 'Órgão',          gm: 16, w1: 'sine', w2: 'sine', mix2: .55, oct2: 1, cut: 7000, q: .5, env: 0, a: .01, d: .1, s: 1, r: .08, vib: 4 },
  { nome: 'Chiptune',       gm: 80, w1: 'square', cut: 14000, q: .5, env: 0, a: .001, d: .12, s: .6, r: .05, vib: 0 },
  { nome: 'Cordas',         gm: 48, w1: 'sawtooth', w2: 'sawtooth', mix2: .9, oct2: 0, det: 9, cut: 2400, q: 1, env: .2, a: .35, d: .6, s: .9, r: .9, vib: 7 },
];

// Bateria: 12 sons (a 2ª oitava do teclado toca os mesmos sons mais agudos)
const DRUMS = ['Bumbo', 'Aro', 'Caixa', 'Palmas', 'Chimbal', 'Tom grave', 'Chimbal aberto', 'Tom médio', 'Shaker', 'Tom agudo', 'Prato', 'Cowbell'];
const GM_DRUM = [36, 37, 38, 39, 42, 41, 46, 45, 70, 48, 49, 56]; // notas General MIDI equivalentes

const midiToFreq = m => 440 * Math.pow(2, (m - 69) / 12);
const clampF = f => Math.min(18000, Math.max(40, f));

class Engine {
  constructor(ctx) {
    this.ctx = ctx;
    const c = ctx;
    this.voices = new Set();

    // Cadeia: faixas -> distorção -> (seco + delay + reverb) -> master -> compressor -> analisador -> saída
    this.input = c.createGain();
    this.shaper = c.createWaveShaper();
    this.shaper.oversample = '2x';
    this.post = c.createGain();
    this.input.connect(this.shaper);
    this.shaper.connect(this.post);

    this.master = c.createGain();
    this.master.gain.value = 0.8;
    this.post.connect(this.master);

    this.delaySend = c.createGain();
    this.delay = c.createDelay(2);
    this.fb = c.createGain();
    this.dlpf = c.createBiquadFilter();
    this.dlpf.type = 'lowpass';
    this.dlpf.frequency.value = 3500;
    this.post.connect(this.delaySend);
    this.delaySend.connect(this.delay);
    this.delay.connect(this.dlpf);
    this.dlpf.connect(this.fb);
    this.fb.connect(this.delay);
    this.dlpf.connect(this.master);

    this.revSend = c.createGain();
    this.conv = c.createConvolver();
    this.conv.buffer = this.makeImpulse(2.8);
    this.post.connect(this.revSend);
    this.revSend.connect(this.conv);
    this.conv.connect(this.master);

    this.comp = c.createDynamicsCompressor();
    this.comp.threshold.value = -10;
    this.comp.ratio.value = 4;
    this.comp.attack.value = 0.005;
    this.comp.release.value = 0.2;
    this.analyser = c.createAnalyser();
    this.analyser.fftSize = 2048;
    this.master.connect(this.comp);
    this.comp.connect(this.analyser);
    this.analyser.connect(c.destination);

    // faixas 0–3 = as do usuário; faixa 4 = acompanhamento da harmonia
    this.tracks = [0, 1, 2, 3, 4].map(() => {
      const g = c.createGain();
      g.connect(this.input);
      return g;
    });

    const len = c.sampleRate * 2;
    this.noiseBuf = c.createBuffer(1, len, c.sampleRate);
    const nd = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) nd[i] = Math.random() * 2 - 1;
  }

  makeImpulse(sec) {
    const c = this.ctx, len = Math.floor(c.sampleRate * sec);
    const b = c.createBuffer(2, len, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = b.getChannelData(ch);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3);
    }
    return b;
  }

  _set(param, v) {
    const t = this.ctx.currentTime;
    param.cancelScheduledValues(t);
    param.setTargetAtTime(v, t, 0.02);
  }

  setFx(fx, bpm) {
    this._set(this.revSend.gain, fx.reverb * 0.9);
    this._set(this.delaySend.gain, fx.delay * 0.7);
    this._set(this.fb.gain, fx.feedback * 0.85);
    this._set(this.delay.delayTime, Math.min(1.9, 60 / bpm * 0.75)); // colcheia pontuada
    const k = fx.drive * 30;
    if (k < 0.05) {
      this.shaper.curve = null;
    } else {
      const n = 2048, curve = new Float32Array(n), norm = Math.tanh(k);
      for (let i = 0; i < n; i++) {
        const x = i / (n - 1) * 2 - 1;
        curve[i] = Math.tanh(k * x) / norm;
      }
      this.shaper.curve = curve;
    }
    this._set(this.post.gain, 1 - fx.drive * 0.45);
  }

  setTrack(i, vol, mute) { this._set(this.tracks[i].gain, mute ? 0 : vol); }
  setVolume(v) { this._set(this.master.gain, v); }

  killAll() { for (const v of [...this.voices]) v.kill(); }

  _register(v, srcs, end, out) {
    this.voices.add(v);
    srcs[0].onended = () => {
      this.voices.delete(v);
      try { out.disconnect(); } catch (e) { /* já desconectado */ }
    };
  }

  // ---------- Sintetizador ----------
  playSynth(ti, p, midi, vel, t) {
    const c = this.ctx, f = midiToFreq(midi);
    const amp = c.createGain();
    amp.gain.value = 0;
    const filt = c.createBiquadFilter();
    filt.type = 'lowpass';
    filt.Q.value = p.q || 0.7;
    filt.connect(amp);
    amp.connect(this.tracks[ti]);

    const srcs = [], detunes = [];
    const addOsc = (type, freq, det, g) => {
      const o = c.createOscillator();
      o.type = type;
      o.frequency.value = freq;
      o.detune.value = det;
      const gn = c.createGain();
      gn.gain.value = g;
      o.connect(gn);
      gn.connect(filt);
      srcs.push(o);
      detunes.push(o.detune);
      return o;
    };

    if (p.w1 === 'fm') {
      const car = addOsc('sine', f, 0, 0.5);
      const mod = c.createOscillator();
      mod.frequency.value = f * (p.fmR || 1);
      const mg = c.createGain();
      const I = f * (p.fmI || 1);
      mg.gain.setValueAtTime(I, t);
      mg.gain.setTargetAtTime(I * 0.08, t, (p.fmDec || 1) / 3);
      mod.connect(mg);
      mg.connect(car.frequency);
      srcs.push(mod);
    } else {
      addOsc(p.w1, f, 0, 0.5);
    }
    if (p.w2 && p.mix2) addOsc(p.w2, f * Math.pow(2, p.oct2 || 0), p.det || 0, 0.5 * p.mix2);
    if (p.noise) {
      const n = c.createBufferSource();
      n.buffer = this.noiseBuf;
      n.loop = true;
      const bp = c.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = Math.min(12000, f * 2);
      bp.Q.value = 1;
      const ng = c.createGain();
      ng.gain.value = p.noise * 2;
      n.connect(bp);
      bp.connect(ng);
      ng.connect(filt);
      srcs.push(n);
    }
    if (p.vib) {
      const l = c.createOscillator();
      l.frequency.value = 5.2;
      const lg = c.createGain();
      lg.gain.setValueAtTime(0, t);
      lg.gain.linearRampToValueAtTime(p.vib, t + 0.5);
      l.connect(lg);
      detunes.forEach(d => lg.connect(d));
      srcs.push(l);
    }

    const peak = vel * 0.3, a = Math.max(0.001, p.a), d = Math.max(0.01, p.d), s = p.s, r = Math.max(0.01, p.r);
    amp.gain.setValueAtTime(0, t);
    amp.gain.linearRampToValueAtTime(peak, t + a);
    amp.gain.setTargetAtTime(peak * s, t + a, d / 3);

    const base = clampF(p.cut * Math.pow(2, (midi - 60) / 24));
    const top = clampF(base * (1 + (p.env || 0) * 6));
    filt.frequency.setValueAtTime(base, t);
    if (top > base) {
      filt.frequency.linearRampToValueAtTime(top, t + a);
      filt.frequency.setTargetAtTime(base, t + a, d / 3);
    }
    srcs.forEach(o => o.start(t));

    const stopAll = when => srcs.forEach(o => { try { o.stop(when); } catch (e) { /* ignora */ } });
    const v = {
      released: false,
      release: tr => {
        if (v.released) return;
        v.released = true;
        tr = Math.max(tr, t + 0.005);
        const g = amp.gain;
        if (g.cancelAndHoldAtTime) {
          g.cancelAndHoldAtTime(tr);
        } else {
          const el = tr - t;
          const val = el < a ? peak * el / a : peak * s + (peak - peak * s) * Math.exp(-(el - a) / (d / 3));
          g.cancelScheduledValues(tr);
          g.setValueAtTime(val, tr);
        }
        g.setTargetAtTime(0, tr, r / 4);
        stopAll(tr + r * 1.5 + 0.05);
      },
      kill: () => {
        v.released = true;
        const now = c.currentTime;
        amp.gain.cancelScheduledValues(now);
        amp.gain.setValueAtTime(amp.gain.value, now);
        amp.gain.setTargetAtTime(0, now, 0.01);
        stopAll(now + 0.08);
      },
    };
    this._register(v, srcs, 0, amp);
    return v;
  }

  // ---------- Bateria ----------
  playDrum(ti, dset, k, vel, t) {
    const c = this.ctx, out = this.tracks[ti];
    k = ((Math.round(k) % 24) + 24) % 24;
    const idx = k % 12, up = k >= 12 ? 1.5 : 1;
    const tune = (dset.tune || 1) * up, dec = dset.decay || 1;
    const bright = 0.6 + (dset.tone == null ? 0.5 : dset.tone) * 0.8;
    const V = vel, srcs = [], outs = [];
    let end = t;

    const env = (peak, decay, att = 0.001) => {
      const g = c.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(Math.max(peak, 0.0002), t + att);
      g.gain.exponentialRampToValueAtTime(0.0001, t + att + decay);
      g.connect(out);
      outs.push(g);
      end = Math.max(end, t + att + decay + 0.02);
      return g;
    };
    const noise = (dest, filters) => {
      const s = c.createBufferSource();
      s.buffer = this.noiseBuf;
      s.loop = true;
      let node = s;
      for (const [type, f, q] of filters) {
        const b = c.createBiquadFilter();
        b.type = type;
        b.frequency.value = Math.min(f, 18000);
        if (q) b.Q.value = q;
        node.connect(b);
        node = b;
      }
      node.connect(dest);
      s.start(t, Math.random() * 1.5);
      srcs.push(s);
    };
    const tonal = (type, f0, f1, sweep, dest) => {
      const o = c.createOscillator();
      o.type = type;
      o.frequency.setValueAtTime(f0, t);
      if (f1) o.frequency.exponentialRampToValueAtTime(f1, t + sweep);
      o.connect(dest);
      o.start(t);
      srcs.push(o);
    };

    switch (idx) {
      case 0: // bumbo
        tonal('sine', 150 * tune, 45 * tune, 0.12, env(V * 1.1, 0.45 * dec));
        noise(env(V * 0.25, 0.012), [['highpass', 3000]]);
        break;
      case 1: // aro
        tonal('triangle', 820 * tune, 0, 0, env(V * 0.6, 0.05 * dec));
        noise(env(V * 0.3, 0.03 * dec), [['bandpass', 2500 * bright, 2]]);
        break;
      case 2: // caixa
        noise(env(V * 0.7, 0.2 * dec), [['highpass', 1200 * bright]]);
        tonal('triangle', 200 * tune, 160 * tune, 0.08, env(V * 0.5, 0.1 * dec));
        break;
      case 3: { // palmas
        const g = c.createGain();
        g.connect(out);
        outs.push(g);
        g.gain.setValueAtTime(0, t);
        for (let i = 0; i < 3; i++) {
          const ti2 = t + i * 0.011;
          g.gain.setValueAtTime(V * 0.8, ti2);
          g.gain.exponentialRampToValueAtTime(V * 0.1, ti2 + 0.009);
        }
        g.gain.setValueAtTime(V * 0.8, t + 0.035);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.035 + 0.2 * dec);
        end = t + 0.06 + 0.2 * dec;
        noise(g, [['bandpass', 1200 * tune, 1.2]]);
        break;
      }
      case 4: noise(env(V * 0.45, 0.05 * dec), [['highpass', 7000 * bright]]); break; // chimbal
      case 5: tonal('sine', 120 * tune, 80 * tune, 0.3, env(V * 0.9, 0.45 * dec)); break; // tom grave
      case 6: noise(env(V * 0.4, 0.45 * dec), [['highpass', 6500 * bright]]); break; // chimbal aberto
      case 7: tonal('sine', 165 * tune, 110 * tune, 0.3, env(V * 0.85, 0.4 * dec)); break; // tom médio
      case 8: noise(env(V * 0.35, 0.08 * dec, 0.02), [['bandpass', 6500 * bright, 2]]); break; // shaker
      case 9: tonal('sine', 230 * tune, 150 * tune, 0.25, env(V * 0.8, 0.35 * dec)); break; // tom agudo
      case 10: noise(env(V * 0.4, 1.4 * dec, 0.003), [['highpass', 4500 * bright]]); break; // prato
      case 11: { // cowbell
        const g = c.createGain();
        const bp = c.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.value = 900 * tune;
        bp.Q.value = 3;
        g.connect(bp);
        bp.connect(env(V * 0.5, 0.35 * dec));
        tonal('square', 540 * tune, 0, 0, g);
        tonal('square', 800 * tune, 0, 0, g);
        break;
      }
    }
    srcs.forEach(o => o.stop(end));
    const v = {
      release: () => {},
      kill: () => {
        const now = c.currentTime;
        outs.forEach(g => { g.gain.cancelScheduledValues(now); g.gain.setTargetAtTime(0, now, 0.01); });
        srcs.forEach(o => { try { o.stop(now + 0.06); } catch (e) { /* ignora */ } });
      },
    };
    this.voices.add(v);
    srcs[0].onended = () => {
      this.voices.delete(v);
      outs.forEach(g => { try { g.disconnect(); } catch (e) { /* ignora */ } });
    };
    return v;
  }

  // ---------- Metrônomo ----------
  click(t, accent, vol) {
    if (vol <= 0) return;
    const c = this.ctx;
    const o = c.createOscillator();
    o.frequency.value = accent ? 1600 : 1100;
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol * 0.5, t + 0.001);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.04);
    o.connect(g);
    g.connect(this.master);
    o.start(t);
    o.stop(t + 0.06);
  }
}
