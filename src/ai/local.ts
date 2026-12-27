/**
 * IA offline: roda um modelo GGUF (Qwen2.5-Instruct) direto no celular com llama.rn.
 * Funciona sem internet depois de baixar o modelo uma vez.
 */
import * as FileSystem from "expo-file-system/legacy";
import type { ChatMsg } from "../persona";
import type { ModelId } from "../storage";

export type LocalModel = {
  id: ModelId;
  label: string;
  size: string;
  url: string;
  nCtx: number;
  nPredict: number;
};

export const LOCAL_MODELS: LocalModel[] = [
  {
    id: "qwen0.5b",
    label: "Leve",
    size: "≈ 470 MB",
    url: "https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct-GGUF/resolve/main/qwen2.5-0.5b-instruct-q4_k_m.gguf",
    nCtx: 2048,
    nPredict: 120,
  },
  {
    id: "qwen1.5b",
    label: "Padrão",
    size: "≈ 1,1 GB",
    url: "https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct-GGUF/resolve/main/qwen2.5-1.5b-instruct-q4_k_m.gguf",
    nCtx: 3072,
    nPredict: 160,
  },
  {
    id: "qwen3b",
    label: "Qualidade",
    size: "≈ 2,1 GB",
    url: "https://huggingface.co/Qwen/Qwen2.5-3B-Instruct-GGUF/resolve/main/qwen2.5-3b-instruct-q4_k_m.gguf",
    nCtx: 4096,
    nPredict: 160,
  },
];

export const modelById = (id: ModelId): LocalModel =>
  LOCAL_MODELS.find((m) => m.id === id) ?? LOCAL_MODELS[1];

const DIR = `${FileSystem.documentDirectory}musa-modelos/`;
const fileFor = (m: LocalModel) => `${DIR}${m.id}.gguf`;

// llama.rn só existe no build nativo (Android). No Expo Go/Web fica indisponível.
let llamaMod: typeof import("llama.rn") | null = null;
try {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  llamaMod = require("llama.rn");
} catch {
  llamaMod = null;
}

export const localAvailable = () => llamaMod != null;

// ---------------- download ----------------

export async function modelStatus(id: ModelId): Promise<"ok" | "faltando"> {
  const m = modelById(id);
  try {
    const info = await FileSystem.getInfoAsync(fileFor(m));
    if (info.exists && (info as { size?: number }).size && (info as { size?: number }).size! > 50_000_000) return "ok";
  } catch {
    /* ignora */
  }
  return "faltando";
}

export async function deleteModel(id: ModelId): Promise<void> {
  await release();
  try {
    await FileSystem.deleteAsync(fileFor(modelById(id)), { idempotent: true });
  } catch {
    /* ignora */
  }
}

let current: { download: FileSystem.DownloadResumable | null } = { download: null };

export async function downloadModel(
  id: ModelId,
  onProgress: (p: number) => void
): Promise<void> {
  const m = modelById(id);
  await FileSystem.makeDirectoryAsync(DIR, { intermediates: true }).catch(() => undefined);
  const target = fileFor(m);
  await FileSystem.deleteAsync(target, { idempotent: true }).catch(() => undefined);
  const dl = FileSystem.createDownloadResumable(m.url, target, {}, (d) => {
    if (d.totalBytesExpectedToWrite > 0) onProgress(d.totalBytesWritten / d.totalBytesExpectedToWrite);
  });
  current.download = dl;
  const res = await dl.downloadAsync();
  current.download = null;
  if (!res || res.status !== 200) throw new Error(`Falha no download (${res?.status ?? "sem conexão"})`);
  onProgress(1);
}

export async function cancelDownload(): Promise<void> {
  try {
    await current.download?.pauseAsync();
  } catch {
    /* ignora */
  }
  current.download = null;
}

// ---------------- inferência ----------------

type Ctx = Awaited<ReturnType<NonNullable<typeof llamaMod>["initLlama"]>>;

let ctx: Ctx | null = null;
let ctxModel: ModelId | null = null;
let loading: Promise<Ctx> | null = null;

export async function release(): Promise<void> {
  if (ctx) {
    try { await ctx.release(); } catch { /* ignora */ }
  }
  ctx = null;
  ctxModel = null;
  loading = null;
}

async function getCtx(id: ModelId): Promise<Ctx> {
  if (!llamaMod) throw new Error("IA local indisponível neste build");
  if (ctx && ctxModel === id) return ctx;
  if (loading) return loading;
  const m = modelById(id);
  if ((await modelStatus(id)) !== "ok") throw new Error("Modelo local não baixado");
  loading = (async () => {
    if (ctx) { try { await ctx.release(); } catch { /* ignora */ } }
    const c = await llamaMod!.initLlama({
      model: fileFor(m),
      n_ctx: m.nCtx,
      n_threads: 4,
      n_gpu_layers: 0,
      use_mlock: false,
    });
    ctx = c;
    ctxModel = id;
    loading = null;
    return c;
  })();
  return loading;
}

export async function askLocal(opts: {
  model: ModelId;
  system: string;
  messages: ChatMsg[];
  onToken?: (t: string) => void;
}): Promise<string> {
  const m = modelById(opts.model);
  const c = await getCtx(opts.model);
  const history = opts.messages.slice(-8).map((x) => ({
    role: x.role === "musa" ? "assistant" : "user",
    content: x.text,
  }));
  const res = await c.completion(
    {
      messages: [{ role: "system", content: opts.system }, ...history],
      n_predict: m.nPredict,
      temperature: 0.8,
      top_p: 0.9,
      top_k: 40,
      stop: ["</s>", "<|im_end|>", "<|endoftext|>", "\nUsuário:", "\nUser:"],
    },
    (data) => {
      if (data.token && opts.onToken) opts.onToken(data.token);
    }
  );
  let text = (res as { text?: string }).text ?? "";
  text = text.replace(/<\|im_end\|>.*$/s, "").trim();
  if (!text) throw new Error("O modelo local não respondeu");
  return text;
}

/** Pré-carrega o modelo (deixa a primeira resposta rápida) */
export function warmup(model: ModelId): void {
  getCtx(model).catch(() => undefined);
}
