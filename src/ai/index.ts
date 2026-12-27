/**
 * Escolhe quem responde:
 *  - "online": Gemini (chave do usuário) ou servidor próprio
 *  - "offline": modelo local (llama.rn)
 *  - "auto": tenta online primeiro, cai para o local quando sem internet ou com erro
 */
import NetInfo from "@react-native-community/netinfo";
import { askGeminiStream, askServer } from "./online";
import { askLocal, localAvailable, modelStatus } from "./local";
import { getGeminiKey, getServerToken, getSettingsSync } from "../storage";
import type { ChatMsg } from "../persona";

export type EngineUsed = "gemini" | "server" | "local";

export type AskResult = { text: string; engine: EngineUsed };

export async function askMusa(opts: {
  system: string;
  messages: ChatMsg[];
  mood: string;
  onToken?: (t: string) => void;
}): Promise<AskResult> {
  const s = getSettingsSync();
  const net = await NetInfo.fetch().catch(() => null);
  const online = net ? net.isConnected !== false && net.isInternetReachable !== false : true;

  const tryOnline = async (): Promise<AskResult> => {
    const key = await getGeminiKey();
    if (key) {
      const text = await askGeminiStream({ apiKey: key, model: s.geminiModel, system: opts.system, messages: opts.messages, onToken: opts.onToken });
      return { text, engine: "gemini" };
    }
    if (s.serverUrl) {
      const token = await getServerToken();
      const text = await askServer({ url: s.serverUrl, token, mood: opts.mood, messages: opts.messages, system: opts.system });
      return { text, engine: "server" };
    }
    throw new Error("Nenhuma IA online configurada");
  };

  const tryLocal = async (): Promise<AskResult> => {
    if (!localAvailable()) throw new Error("IA local indisponível neste build");
    if ((await modelStatus(s.offlineModel)) !== "ok") throw new Error("Modelo offline não baixado");
    const text = await askLocal({ model: s.offlineModel, system: opts.system, messages: opts.messages, onToken: opts.onToken });
    return { text, engine: "local" };
  };

  if (s.aiMode === "online") {
    if (!online) throw new Error("Sem internet agora. Ligue o modo offline nas configurações.");
    return tryOnline();
  }
  if (s.aiMode === "offline") return tryLocal();

  // auto
  if (online) {
    try {
      return await tryOnline();
    } catch (e) {
      try {
        return await tryLocal();
      } catch {
        throw e instanceof Error ? e : new Error("Falha na IA");
      }
    }
  }
  return tryLocal();
}
