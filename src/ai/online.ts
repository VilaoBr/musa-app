/**
 * IA online: Gemini (Google AI Studio) direto do celular ou um servidor próprio (/chat).
 */
import type { ChatMsg } from "../persona";

export type EngineInfo = { id: "gemini" | "server" | "local"; label: string };

export function isAbort(e: unknown): boolean {
  return e instanceof Error && (e.name === "AbortError" || /abort/i.test(e.message));
}

async function withTimeout<T>(p: (signal: AbortSignal) => Promise<T>, ms: number): Promise<T> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  try {
    return await p(ctrl.signal);
  } finally {
    clearTimeout(timer);
  }
}

/** Gemini REST: systemInstruction + contents */
export async function askGemini(opts: {
  apiKey: string;
  model: string;
  system: string;
  messages: ChatMsg[];
  signal?: AbortSignal;
}): Promise<string> {
  const model = opts.model.trim() || "gemini-2.5-flash";
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(opts.apiKey)}`;
  const body = {
    systemInstruction: { parts: [{ text: opts.system }] },
    contents: opts.messages.map((m) => ({
      role: m.role === "musa" ? "model" : "user",
      parts: [{ text: m.text }],
    })),
    generationConfig: {
      temperature: 0.9,
      topP: 0.95,
      maxOutputTokens: 400,
    },
  };
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: opts.signal,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = data?.error?.message || `HTTP ${res.status}`;
    throw new Error(`Gemini: ${msg}`);
  }
  const parts = data?.candidates?.[0]?.content?.parts ?? [];
  const text = parts.map((p: { text?: string }) => p.text ?? "").join("").trim();
  if (!text) throw new Error("Gemini não respondeu");
  return text;
}

function geminiBody(opts: { system: string; messages: ChatMsg[] }) {
  return {
    systemInstruction: { parts: [{ text: opts.system }] },
    contents: opts.messages.map((m) => ({
      role: m.role === "musa" ? "model" : "user",
      parts: [{ text: m.text }],
    })),
    generationConfig: { temperature: 0.9, topP: 0.95, maxOutputTokens: 400 },
  };
}

/**
 * Gemini com streaming (SSE): chama onToken a cada pedaço para a resposta
 * aparecer/falar na hora. Cai para a chamada normal se o aparelho não
 * suportar leitura contínua do corpo.
 */
export async function askGeminiStream(opts: {
  apiKey: string;
  model: string;
  system: string;
  messages: ChatMsg[];
  onToken?: (partial: string) => void;
  signal?: AbortSignal;
}): Promise<string> {
  const model = opts.model.trim() || "gemini-2.5-flash";
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse&key=${encodeURIComponent(opts.apiKey)}`;
  let res: Response;
  try {
    res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(geminiBody(opts)),
      signal: opts.signal,
    });
  } catch {
    return askGemini(opts);
  }
  if (!res.ok || !res.body) {
    try { await res.text(); } catch { /* ignora */ }
    return askGemini(opts);
  }
  const reader = (res.body as unknown as { getReader?: () => ReadableStreamDefaultReader<Uint8Array> }).getReader?.();
  if (!reader) return askGemini(opts);

  const decoder = new TextDecoder();
  let buffer = "";
  let full = "";
  const consume = (chunk: string) => {
    buffer += chunk;
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";
    for (const line of lines) {
      const t = line.trim();
      if (!t.startsWith("data:")) continue;
      const json = t.slice(5).trim();
      if (!json || json === "[DONE]") continue;
      try {
        const data = JSON.parse(json);
        const parts = data?.candidates?.[0]?.content?.parts ?? [];
        const piece = parts.map((p: { text?: string }) => p.text ?? "").join("");
        if (piece) {
          full += piece;
          opts.onToken?.(full);
        }
      } catch {
        /* pedaço incompleto: ignora */
      }
    }
  };
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) consume(decoder.decode(value, { stream: true }));
    }
    consume(decoder.decode());
  } catch (e) {
    if (full.trim()) return full.trim();
    throw e;
  }
  const text = full.trim();
  if (!text) return askGemini(opts);
  return text;
}

/** Servidor próprio (pasta server/), compatível com o musa-chat: POST /chat */
export async function askServer(opts: {
  url: string;
  token?: string;
  mood: string;
  messages: ChatMsg[];
  system?: string;
  signal?: AbortSignal;
}): Promise<string> {
  const base = opts.url.trim().replace(/\/+$/, "");
  const res = await fetch(`${base}/chat`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(opts.token ? { Authorization: `Bearer ${opts.token}` } : {}),
    },
    body: JSON.stringify({ mood: opts.mood, system: opts.system, messages: opts.messages }),
    signal: opts.signal,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data?.reply) {
    throw new Error(data?.error || `Servidor: HTTP ${res.status}`);
  }
  return String(data.reply).trim();
}

export { withTimeout };
