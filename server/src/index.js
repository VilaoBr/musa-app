/**
 * Servidor opcional da Musa.
 *
 * POST /chat  { mood, system?, messages: [{role:"user"|"musa", text}] }
 *          -> { reply }
 * GET  /      -> { ok: true, ... } (health check)
 *
 * Provedor (em ordem):
 *  1. Gemini  (GEMINI_API_KEY)  — padrão gemini-2.5-flash
 *  2. OpenAI  (OPENAI_API_KEY)  — padrão gpt-4o-mini
 *
 * Autenticação opcional: defina SERVER_TOKEN e o app manda
 * "Authorization: Bearer <token>". Sem token configurado, aceita qualquer um.
 */
require("dotenv").config();
const express = require("express");
const cors = require("cors");

const app = express();
app.use(cors());
app.use(express.json({ limit: "256kb" }));

const PORT = Number(process.env.PORT || 8787);
const SERVER_TOKEN = (process.env.SERVER_TOKEN || "").trim();
const GEMINI_KEY = (process.env.GEMINI_API_KEY || "").trim();
const OPENAI_KEY = (process.env.OPENAI_API_KEY || "").trim();
const GEMINI_MODEL = (process.env.GEMINI_MODEL || "gemini-2.5-flash").trim();
const OPENAI_MODEL = (process.env.OPENAI_MODEL || "gpt-4o-mini").trim();

const MOOD_FALLBACK = {
  muse: "Você é a Musa, companheira digital criativa e brincalhona. Responda em português do Brasil, curto (1 a 3 frases), carinhosa, com no máximo 1 ou 2 emojis.",
  trabalho: "Você é a Musa, companheira digital focada e organizada. Responda em português do Brasil, curto e objetivo, carinhosa, com no máximo 1 emoji.",
  noite: "Você é a Musa, companheira digital calma e carinhosa. Responda em português do Brasil, curto e aconchegante, com no máximo 1 ou 2 emojis.",
};

function auth(req, res, next) {
  if (!SERVER_TOKEN) return next();
  const h = req.headers.authorization || "";
  const token = h.replace(/^Bearer\s+/i, "").trim();
  if (token !== SERVER_TOKEN) {
    return res.status(401).json({ error: "Token inválido" });
  }
  return next();
}

async function askGemini(system, messages) {
  const url =
    "https://generativelanguage.googleapis.com/v1beta/models/" +
    encodeURIComponent(GEMINI_MODEL) +
    ":generateContent?key=" +
    encodeURIComponent(GEMINI_KEY);
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: system }] },
      contents: messages.map((m) => ({
        role: m.role === "musa" ? "model" : "user",
        parts: [{ text: m.text }],
      })),
      generationConfig: { temperature: 0.9, topP: 0.95, maxOutputTokens: 400 },
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.error?.message || `Gemini HTTP ${res.status}`);
  const parts = data?.candidates?.[0]?.content?.parts ?? [];
  const text = parts.map((p) => p.text || "").join("").trim();
  if (!text) throw new Error("Gemini não respondeu");
  return text;
}

async function askOpenAI(system, messages) {
  const res = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${OPENAI_KEY}`,
    },
    body: JSON.stringify({
      model: OPENAI_MODEL,
      temperature: 0.9,
      max_tokens: 400,
      messages: [
        { role: "system", content: system },
        ...messages.map((m) => ({
          role: m.role === "musa" ? "assistant" : "user",
          content: m.text,
        })),
      ],
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.error?.message || `OpenAI HTTP ${res.status}`);
  const text = (data?.choices?.[0]?.message?.content || "").trim();
  if (!text) throw new Error("OpenAI não respondeu");
  return text;
}

app.get("/", (_req, res) => {
  res.json({
    ok: true,
    name: "musa-server",
    provider: GEMINI_KEY ? "gemini" : OPENAI_KEY ? "openai" : "nenhum",
    auth: Boolean(SERVER_TOKEN),
  });
});

app.post("/chat", auth, async (req, res) => {
  try {
    const body = req.body || {};
    const mood = typeof body.mood === "string" ? body.mood : "muse";
    const system =
      (typeof body.system === "string" && body.system.trim()) ||
      MOOD_FALLBACK[mood] ||
      MOOD_FALLBACK.muse;
    const raw = Array.isArray(body.messages) ? body.messages : [];
    const messages = raw
      .filter((m) => m && typeof m.text === "string" && m.text.trim())
      .slice(-12)
      .map((m) => ({ role: m.role === "musa" ? "musa" : "user", text: m.text.trim() }));
    if (!messages.length) {
      return res.status(400).json({ error: "messages vazio" });
    }
    let reply;
    if (GEMINI_KEY) reply = await askGemini(system, messages);
    else if (OPENAI_KEY) reply = await askOpenAI(system, messages);
    else {
      return res.status(500).json({
        error: "Servidor sem chave: defina GEMINI_API_KEY (ou OPENAI_API_KEY) no .env",
      });
    }
    return res.json({ reply });
  } catch (e) {
    return res.status(500).json({ error: e instanceof Error ? e.message : String(e) });
  }
});

app.listen(PORT, () => {
  // eslint-disable-next-line no-console
  console.log(`Musa server na porta ${PORT} (provedor: ${GEMINI_KEY ? "gemini" : OPENAI_KEY ? "openai" : "nenhum"})`);
});
