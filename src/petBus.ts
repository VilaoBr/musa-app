/**
 * Liga o app à Musa que está na tela.
 * - Se ela está flutuando (overlay), manda pelo módulo nativo.
 * - Se está na aba "Musa" do app, manda para o WebView aberto (e guarda a última mensagem).
 */
import type { MusaPetMessage } from "../modules/overlay-pet/src/OverlayPet.types";
import { isPetRunning, sendToPet } from "../modules/overlay-pet/src/OverlayPetModule";

type Listener = (msg: MusaPetMessage) => void;

const listeners = new Set<Listener>();
let lastEnv: MusaPetMessage | null = null;

export function onPetMessage(l: Listener): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}

export function broadcastToPet(msg: MusaPetMessage): void {
  if (msg.type === "env") lastEnv = msg;
  if (isPetRunning()) sendToPet(msg);
  listeners.forEach((l) => {
    try { l(msg); } catch { /* ignora */ }
  });
}

export const sendCommand = (action: string, extra: Partial<{ text: string; outfit: string }> = {}) =>
  broadcastToPet({ type: "command", action, ...extra });

export const sendChatBubble = (text: string, kind?: string) =>
  broadcastToPet({ type: "chat", text, kind });

/** Mão na orelha: ela está escutando (opcionalmente mostrando o que ouviu) */
export const setListening = (active: boolean, text?: string) =>
  broadcastToPet({ type: "listening", active, text });

/** Boca dela falando (frames de boca aberta/fechada) */
export const setSpeaking = (active: boolean) =>
  broadcastToPet({ type: "speaking", active });

export function getLastEnv(): MusaPetMessage | null {
  return lastEnv;
}

/** Configuração atual da Musa (tamanho, estilo) */
export function petConfig(style: string, size: number): MusaPetMessage {
  return { type: "config", style: style as "fiel" | "chibi", size };
}
