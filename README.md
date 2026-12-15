# VINNNI — sintetizador de bolso

Sintetizador no navegador, instalável como app (PWA). Sem bibliotecas: só Web Audio.

- 10 timbres (piano elétrico, pad, baixo, lead, flauta, sino, harpa, órgão, chiptune, cordas) + bateria com 12 sons
- 4 faixas com gravador em loop, contagem, metrônomo e quantização
- Efeitos: reverb, eco, distorção
- Teclas do computador configuráveis (botão **Teclas**)
- Salva/abre projeto `.json`, exporta/importa MIDI `.mid`, exporta áudio `.wav`

## Como abrir no PC

Na pasta `Projeto_musica`:

```
.venv\Scripts\python.exe -m http.server 8765 --directory sintetizador
```

Depois abra http://localhost:8765 no Chrome ou no Edge. Para instalar como app, use o ícone "Instalar" na barra de endereço.
(Dá para abrir o `index.html` com dois cliques, mas aí a instalação e o modo offline não funcionam.)

## Arquivos

| arquivo | o que faz |
|---|---|
| `engine.js` | motor de som: timbres (`PRESETS`), bateria, efeitos, metrônomo |
| `midi.js` | ler e escrever `.mid` |
| `app.js` | interface, gravador, botões giratórios, tela, arquivos |
| `style.css` | visual |
| `sw.js` + `manifest.webmanifest` | app instalável e offline (ao mudar arquivos, troque `vinnni-v1` no `sw.js`) |

## Formato do projeto (.json)

```js
{
  bpm: 100, bars: 4,          // compassos de 4 tempos
  quant: 3,                   // 0 livre, 1 = 1/4, 2 = 1/8, 3 = 1/16, 4 = 1/8 tercina
  fx: { reverb, delay, feedback, drive },   // 0..1
  tracks: [                   // sempre 4
    { inst: { kind: 'synth', preset: 0, p: {...} } | { kind: 'drums', tune, decay, tone },
      vol: 0.8, mute: false,
      notes: [ { t: 0, d: 0.5, n: 60, v: 0.8 } ] }  // t/d em tempos, n = nota MIDI, v = força 0..1
  ]
}
```

Na bateria, `n = 36 + índice` (0 bumbo, 1 aro, 2 caixa, 3 palmas, 4 chimbal, 5 tom grave, 6 chimbal aberto,
7 tom médio, 8 shaker, 9 tom agudo, 10 prato, 11 cowbell; +12 = mesmo som mais agudo).
