# Musa 💜

Sua companheira digital no celular: uma garota gótica de anime que mora na tela,
anda, dança, dorme, sente calor e frio — e conversa com você **por texto e por voz**,
online (Gemini) ou **100% offline** com IA rodando no próprio aparelho.

Repositório **público** do projeto. App Android (Expo / React Native).

## O que ela faz

- **Fica na sua tela por cima dos outros apps** (overlay Android): anda, passeia,
  dança, gira, senta, dorme, tem hobbies (música, desenho, leitura, selfie, café, jogos).
- **Interação por toque**: tocar = carinho · tocar 2x = conversar por voz ·
  segurar/apertar forte = ela escapa e cai · arrastar = leva ela · passar o dedo = carinho.
- **Humor e roupas automáticas**: animada, sonolenta, feliz, preguiçosa… muda sozinha
  conforme o horário e o clima (calor → roupa de calor, frio → casaco, noite → pijama).
  Você também manda: “dorme”, “dança”, “vem cá”, “troca de roupa”, “pijama”…
- **Conversa fluida por voz**: toca no microfone (ou toca 2x nela) → ela coloca a
  **mão na orelha** em sinal de “estou escutando” → você fala → a IA responde com
  **streaming** (o texto aparece na hora) e ela **fala a resposta** com voz em pt-BR.
  Dá pra interromper tocando no microfone de novo.
- **Três modos de conversa**: Muse (criativa), Trabalho (focada) e Noite (calma).

## IA: online e offline

Em **Configurações → Cérebro da Musa**:

| Modo | Como funciona |
|---|---|
| **Automático** | Tenta online; sem internet ou com erro, cai para o modelo no celular |
| **Online** | Gemini direto do app (sua chave) ou seu servidor (`server/`) |
| **Offline** | Modelo Qwen2.5 (GGUF) rodando no aparelho com `llama.rn` — sem internet |

### Online com Gemini (a sua chave)

1. Crie uma chave grátis em [Google AI Studio](https://aistudio.google.com/apikey).
2. No app: **Configurações → IA online (Google Gemini)** → cole a chave.
   Ela fica guardada no **SecureStore** (criptografado no aparelho), nunca no GitHub.
3. Modelo padrão: `gemini-2.5-flash` (dá pra trocar no campo “Modelo”).

### Online pelo seu servidor (chave fora do celular)

Suba a pasta [`server/`](server/README.md) (Docker incluso), defina
`GEMINI_API_KEY` no `.env` do servidor e cole a URL em
**Configurações → Ou seu próprio servidor**.

### Offline (modelo no celular)

**Configurações → IA offline** → baixe um modelo (precisa de Wi-Fi na primeira vez):

- **Leve** — Qwen2.5-0.5B (≈0,5 GB)
- **Padrão** — Qwen2.5-1.5B (≈1,1 GB) ← recomendado
- **Qualidade** — Qwen2.5-3B (≈2,1 GB)

Depois disso ela conversa sem internet nenhuma.

## Instalar o APK

1. Vá em **Actions** neste repositório → última execução de
   “Android (APK da Musa)” → baixe o artefato **`musa-apk`**
   (ou crie uma tag `v1.0.0` para publicar o APK numa Release).
2. Abra o `.apk` no Android e permita “instalar apps de fontes desconhecidas”.
3. Abra o app **Musa** → aba **Musa** → **“Deixar ela flutuando na tela”** →
   permita **“Exibir sobre outros apps”**.
4. Dica: em **Configurações → Bateria sem limites**, impeça o sistema de matar ela.

## Voz

- Botão de microfone no chat: escuta em **pt-BR** com texto parcial em tempo real.
- Enquanto escuta, ela fica de **mão na orelha** (sprite `pose-escutando.webp`) e,
  quando fala, alterna a boca aberta/fechada (`expr-fala-a/b.webp`).
- Em **Configurações → Voz da Musa**: liga/desliga a fala dela, velocidade
  (Calma/Normal/Animada), **conversa contínua** (ela volta a escutar sozinha
  depois de falar) e botão para testar a voz.

## Imagens da Musa (sprites)

Arte principal (fiel à referência): `assets/pet/fiel/musa-padrao.png`, convertida
para `modules/overlay-pet/android/src/main/assets/musa-pet/img/padrao.webp`.
Existe também o estilo **Chibi** opcional (`chibi-*.webp`), trocável na aba Musa.

Arquivos que o motor já sabe usar assim que existirem em
`modules/overlay-pet/android/src/main/assets/musa-pet/img/` (sem quebrar nada se faltarem):

- `pose-escutando.webp` — mão na orelha “estou escutando”
- `expr-fala-a.webp` / `expr-fala-b.webp` — boca aberta/fechada falando
- `expr-{feliz,sonolenta,animada,triste,tonta,carinho,pisca,bravinha,apaixonada}.webp`
- `musa-{pijama,calor,frio,casual}.webp`
- `pose-{danca,dormindo,sentada,pulando}.webp`

Todas com o **mesmo enquadramento 2:3** da referência (530×1528), fundo verde
uniforme `#00FF00` (o recorte transparente é feito ao importar) e a mesma pose/escala.

## Estrutura

```
App.tsx                       abas Chat | Musa | Config
src/
  MusaContext.tsx             estado global, envio/streaming, integração de voz
  voice.ts                    microfone (pt-BR) + fala (TTS) da Musa
  persona.ts                  personalidade e modos Muse/Trabalho/Noite
  commands.ts                 “dança”, “dorme”, “vem cá”… → comandos da tela
  petBus.ts                   liga o app à Musa flutuante / aba Musa
  ai/online.ts                Gemini (REST + streaming SSE) e servidor /chat
  ai/index.ts                 roteador online/offline/automático
  ai/local.ts                 llama.rn + download dos modelos GGUF
  weather.ts                  Open-Meteo (calor/frio/noite → roupas)
  storage.ts                  configurações, histórico e chaves (SecureStore)
  screens/                    Chat, Musa (overlay) e Configurações
modules/overlay-pet/          módulo Android: serviço de overlay + WebView (pet.js)
server/                       servidor opcional POST /chat (Express + Docker)
.github/workflows/android.yml build do APK a cada push/tag
```

## Desenvolver

```bash
npm ci
npx expo start            # abre o Metro
npx @expo/agent-cli typecheck
npx @expo/agent-cli lint
npx expo prebuild -p android   # gera android/ (não commitar a pasta)
```

O APK é gerado pelo GitHub Actions (`.github/workflows/android.yml`):
`prebuild` → `./gradlew assembleDebug` → artefato `musa-apk`
(e Release quando houver tag `v*`).

## Privacidade

- Chave do Gemini e token do servidor: **SecureStore**, só no aparelho.
- Modelos offline e histórico: armazenamento do app.
- A localização (aproximada) é usada só para clima/roupas via Open-Meteo.
- O `.env` do servidor está no `.gitignore`.

Feita com 💜 por VilaoBr.
