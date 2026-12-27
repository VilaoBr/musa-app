/**
 * Voz da Musa:
 *  - Microfone (expo-speech-recognition) em pt-BR, com resultados parciais.
 *  - Fala (expo-speech) com voz feminina em pt-BR quando disponível.
 *
 * Fluxo pensado para ser fluido: você fala -> a Musa faz mão na orelha ->
 * o texto parcial aparece -> ao parar de falar, a IA responde e ela fala.
 */
import { Platform } from "react-native";
import * as React from "react";
import * as Speech from "expo-speech";
import {
  ExpoSpeechRecognitionModule,
  useSpeechRecognitionEvent,
} from "expo-speech-recognition";
import { getSettingsSync } from "./storage";
import { setListening, setSpeaking } from "./petBus";

export type VoiceState = "parado" | "escutando" | "falando";
export type VoiceHandlers = {
  onFinal: (text: string) => void;
  onError?: (msg: string) => void;
  onState?: (s: VoiceState) => void;
};

const LANG = "pt-BR";

let handlers: VoiceHandlers | null = null;
let state: VoiceState = "parado";
let wantListen = false; // usuário pediu para escutar (modo conversa)
let sessionId = 0;
let restartTimer: ReturnType<typeof setTimeout> | null = null;
let finalTimer: ReturnType<typeof setTimeout> | null = null;
let sentFinal = false;
let chosenVoiceId: string | undefined;

function setState(s: VoiceState) {
  if (state === s) return;
  state = s;
  handlers?.onState?.(s);
  if (s === "escutando") setListening(true);
  else setListening(false);
  if (s === "falando") setSpeaking(true);
  else if (s !== "escutando") setSpeaking(false);
}

function clearTimers() {
  if (restartTimer) clearTimeout(restartTimer);
  if (finalTimer) clearTimeout(finalTimer);
  restartTimer = null;
  finalTimer = null;
}

function friendlyError(code: string, message: string): string {
  switch (code) {
    case "not-allowed":
      return "Permissão do microfone negada. Libere o microfone nas configurações do app 💜";
    case "service-not-allowed":
      return "O reconhecimento de voz não está disponível neste aparelho. Tenta digitar, vida 💜";
    case "language-not-supported":
      return "O português não está disponível no reconhecedor deste aparelho.";
    case "network":
      return "O reconhecedor precisou de internet e falhou. Confere a conexão?";
    case "busy":
    case "too-many-requests":
      return "A Musa tá meio ocupada escutando… tenta de novo já já.";
    case "no-speech":
    case "speech-timeout":
      return ""; // silêncio: ela só volta a escutar, sem reclamar
    case "aborted":
      return "";
    default:
      return message ? `Não consegui ouvir direito: ${message}` : "Não consegui ouvir direito.";
  }
}

async function pickVoice(): Promise<string | undefined> {
  if (chosenVoiceId) return chosenVoiceId;
  try {
    const voices = await Speech.getAvailableVoicesAsync();
    const pt = voices.filter((v) => /^pt/i.test(v.language));
    const fem = pt.find((v) => /female|mulher|maria|luciana|francisca|joana|vitoria|camila|fernanda/i.test(v.name + " " + v.identifier));
    chosenVoiceId = (fem ?? pt[0])?.identifier;
  } catch {
    chosenVoiceId = undefined;
  }
  return chosenVoiceId;
}

function startListeningNow() {
  if (!handlers) return;
  const mySession = ++sessionId;
  try {
    ExpoSpeechRecognitionModule.start({
      lang: LANG,
      interimResults: true,
      maxAlternatives: 1,
      addsPunctuation: false,
      contextualStrings: ["Musa", "vida"],
      androidAudioFocus: true,
    });
    setState("escutando");
    // segurança: se o aparelho não disparar 'start', força o gesto mesmo assim
    setTimeout(() => {
      if (sessionId === mySession && wantListen && state === "parado") setState("escutando");
    }, 350);
  } catch (e) {
    wantListen = false;
    setState("parado");
    handlers?.onError?.(e instanceof Error ? e.message : "Falha ao ligar o microfone.");
  }
}

function scheduleRestart() {
  if (!wantListen) return;
  if (restartTimer) clearTimeout(restartTimer);
  restartTimer = setTimeout(() => {
    if (wantListen && state !== "falando") startListeningNow();
  }, 250);
}

function deliverFinal(text: string) {
  const t = text.trim();
  if (!t || sentFinal) return;
  sentFinal = true;
  setListening(false, t);
  handlers?.onFinal(t);
}

/** Chame uma vez (no provider) para registrar os eventos nativos. */
export function useMusaVoice(h: VoiceHandlers | null): void {
  React.useEffect(() => {
    handlers = h;
  }, [h]);

  useSpeechRecognitionEvent("start", () => {
    sentFinal = false;
    setState("escutando");
  });

  useSpeechRecognitionEvent("speechstart", () => setState("escutando"));

  useSpeechRecognitionEvent("result", (event) => {
    const best = event.results?.[0];
    const transcript = (best?.transcript ?? "").trim();
    if (!transcript) return;
    if (event.isFinal) {
      if (finalTimer) clearTimeout(finalTimer);
      deliverFinal(transcript);
      return;
    }
    // parcial: mostra o que ela está ouvindo e agenda o fim da frase
    sentFinal = false;
    setListening(true, transcript);
    if (finalTimer) clearTimeout(finalTimer);
    finalTimer = setTimeout(() => deliverFinal(transcript), 900);
  });

  useSpeechRecognitionEvent("end", () => {
    if (state === "escutando") setState("parado");
    if (wantListen && handlers) scheduleRestart();
  });

  useSpeechRecognitionEvent("error", (event) => {
    const msg = friendlyError(event.error, event.message);
    if (msg) handlers?.onError?.(msg);
    if (state === "escutando") setState("parado");
    if (event.error === "not-allowed" || event.error === "service-not-allowed") wantListen = false;
    if (wantListen && handlers) scheduleRestart();
  });
}

export const voiceSupported = () =>
  Platform.OS === "android" || Platform.OS === "ios";

export function getVoiceState(): VoiceState {
  return state;
}

/** Liga o microfone (pede permissão se precisar). Resolve false se não der. */
export async function startListening(): Promise<boolean> {
  if (!voiceSupported()) return false;
  try {
    await Speech.stop().catch(() => undefined);
  } catch {
    /* ignora */
  }
  setSpeaking(false);
  try {
    const perm = await ExpoSpeechRecognitionModule.requestPermissionsAsync();
    if (!perm.granted) return false;
  } catch {
    /* segue: o start pode funcionar mesmo assim */
  }
  wantListen = true;
  sentFinal = false;
  startListeningNow();
  return true;
}

/** Para de escutar (sem enviar nada). */
export function stopListening() {
  wantListen = false;
  clearTimers();
  try {
    ExpoSpeechRecognitionModule.abort();
  } catch {
    /* ignora */
  }
  setState("parado");
  setListening(false);
}

/** Ela fala o texto em voz alta. Pausa a escuta enquanto fala. */
export async function speakText(text: string): Promise<void> {
  const s = getSettingsSync();
  const clean = text
    .replace(/[*_`#>]/g, "")
    .replace(/https?:\/\/\S+/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 600);
  if (!clean) return;

  const resumeAfter = wantListen;
  wantListen = false;
  clearTimers();
  try {
    ExpoSpeechRecognitionModule.abort();
  } catch {
    /* ignora */
  }
  setListening(false);
  setState("falando");

  const voice = await pickVoice();
  await new Promise<void>((resolve) => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      resolve();
    };
    try {
      Speech.speak(clean, {
        language: LANG,
        voice,
        rate: s.voiceRate || 1,
        pitch: 1.12,
        onDone: finish,
        onStopped: finish,
        onError: finish,
      });
    } catch {
      finish();
    }
    // rede de segurança para aparelhos onde o TTS não chama os callbacks
    setTimeout(finish, Math.min(20000, 2500 + clean.length * 90));
  });

  setSpeaking(false);
  if (state === "falando") setState("parado");
  if (resumeAfter && handlers) {
    wantListen = true;
    scheduleRestart();
  }
}

/** Interrompe a fala dela (e a escuta, se estiver no meio). */
export async function stopSpeaking(): Promise<void> {
  wantListen = false;
  clearTimers();
  try {
    await Speech.stop();
  } catch {
    /* ignora */
  }
  try {
    ExpoSpeechRecognitionModule.abort();
  } catch {
    /* ignora */
  }
  setSpeaking(false);
  setListening(false);
  if (state !== "parado") setState("parado");
}
