# Servidor opcional da Musa

Um Express pequenininho que recebe `POST /chat` e responde `{ reply }` usando
Gemini (ou OpenAI). Serve para você **não precisar colar a chave no celular**:
o app chama este servidor, e a chave fica só aqui.

## Rodar local

```bash
cd server
cp .env.example .env   # preencha GEMINI_API_KEY
npm install
npm start              # porta 8787
```

Teste:

```bash
curl http://localhost:8787/
curl -X POST http://localhost:8787/chat \
  -H "Content-Type: application/json" \
  -d '{"mood":"muse","messages":[{"role":"user","text":"oi, Musa"}]}'
```

## Rodar com Docker

```bash
cd server
docker build -t musa-server .
docker run --env-file .env -p 8787:8787 musa-server
```

## No app

Em **Configurações → Ou seu próprio servidor**, cole a URL pública
(ex.: `https://musa.seudominio.com`) e, se definiu `SERVER_TOKEN`, a senha.
O modo “Automático” tenta Gemini direto primeiro; se não houver chave no
celular, usa este servidor; sem internet, cai para o modelo offline.

> O `.env` está no `.gitignore` — a chave nunca vai para o GitHub.
