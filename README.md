# VINNNI — sintetizador de bolso

Sintetizador no navegador, instalável como app (PWA). Sem bibliotecas: só Web Audio.

- 10 timbres (piano elétrico, pad, baixo, lead, flauta, sino, harpa, órgão, chiptune, cordas) + bateria com 12 sons
- 4 faixas com gravador em loop, contagem, metrônomo e quantização
- Efeitos: reverb, eco, distorção
- Teclas do computador configuráveis (botão **Teclas**)
- Guia de harmonia (botão **Harmonia**): o teclado acende as notas do acorde da vez; 13 progressões, tom pelo círculo das quintas,
  nome da cadência, função de cada acorde e acompanhamento (acordes com condução de vozes, arpejo ou baixo)
- Modo **Músicas**: aprenda músicas prontas (9 de domínio público) ou qualquer `.mid` — Ouvir, Esperar (a música espera você acertar a nota) ou No tempo (com pontuação)
- No celular: em pé, o aparelho aparece deitado (é só virar o celular, mesmo com a rotação travada); as teclas mostram o nome das notas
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
| `harmonia.js` | teoria: tons, progressões (`PROGS`), cadências, condução de vozes, acompanhamento |
| `songs.js` | as músicas prontas (`SONGS`, em texto: `E4:2` = Mi de 2 tempos) e o acompanhamento delas |
| `musica.js` | modo MÚSICAS: relógio da música, modos Ouvir/Esperar/No tempo, teclas acesas e tela |
| `midi.js` | ler e escrever `.mid` (com marcadores dos acordes) |
| `app.js` | interface, gravador, botões giratórios, tela, arquivos |
| `style.css` | visual |
| `sw.js` + `manifest.webmanifest` | app instalável e offline (ao mudar arquivos, aumente o número em `vinnni-v4` no `sw.js`) |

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
  ],
  harm: { on: false, key: 0,  // tom: 0 = Dó ... 11 = Si
          prog: 0, dur: 1,    // índices em HARM.PROGS e HARM.DURS (0 = 2 tempos, 1 = 1 compasso, 2 = 2 compassos)
          acomp: 0 }          // 0 nada, 1 acordes, 2 arpejo, 3 baixo
}
```

Na bateria, `n = 36 + índice` (0 bumbo, 1 aro, 2 caixa, 3 palmas, 4 chimbal, 5 tom grave, 6 chimbal aberto,
7 tom médio, 8 shaker, 9 tom agudo, 10 prato, 11 cowbell; +12 = mesmo som mais agudo).
