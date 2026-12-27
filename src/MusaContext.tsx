import * as React from "react";
import { AppState, type AppStateStatus } from "react-native";
import { askMusa } from "./ai";
import { parseCommand } from "./commands";
import { greetingFor, systemPrompt, WELCOME, type ChatMsg } from "./persona";
import { broadcastToPet, sendChatBubble, sendCommand, setListening } from "./petBus";
import { DEFAULTS, loadHistory, loadSettings, saveHistory, saveSettings, type Settings } from "./storage";
import { getWeather, type WeatherNow } from "./weather";
import {
  getVoiceState, speakText, startListening, stopListening, stopSpeaking,
  useMusaVoice, voiceSupported, type VoiceState,
} from "./voice";
import type { MusaPetEvent } from "../modules/overlay-pet/src/OverlayPet.types";

export type UiMsg = { id: string; role: "user" | "musa" | "sistema"; text: string; t: number; err?: boolean; quiet?: boolean };

type MusaState = {
  ready: boolean;
  settings: Settings;
  update: (patch: Partial<Settings>) => Promise<void>;
  messages: UiMsg[];
  thinking: boolean;
  send: (text: string, opts?: { fromVoice?: boolean }) => Promise<void>;
  quickCommand: (action: string) => void;
  clearChat: () => Promise<void>;
  weather: WeatherNow | null;
  refreshWeather: () => Promise<void>;
  engine: string;
  lastEvent: MusaPetEvent | null;
  handlePetEvent: (e: MusaPetEvent) => void;
  voiceState: VoiceState;
  voiceError: string;
  voiceSupported: boolean;
  toggleVoice: () => Promise<void>;
  startVoice: () => Promise<void>;
  stopVoice: () => Promise<void>;
};

const Ctx = React.createContext<MusaState | null>(null);

const uid = () => Math.random().toString(36).slice(2) + Date.now().toString(36);

const SPONTANEOUS = [
  "Tô entediada aqui 👀",
  "Vida, você tá aí? 💜",
  "Abre pra conversar comigo? 🖤",
  "Fiz um desenho enquanto você não tava ✨",
  "Bora um cafézinho virtual? ☕",
];

export function MusaProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = React.useState(false);
  const [settings, setSettings] = React.useState<Settings>(DEFAULTS);
  const [messages, setMessages] = React.useState<UiMsg[]>([]);
  const [thinking, setThinking] = React.useState(false);
  const [weather, setWeather] = React.useState<WeatherNow | null>(null);
  const [engine, setEngine] = React.useState("—");
  const [lastEvent, setLastEvent] = React.useState<MusaPetEvent | null>(null);
  const [voiceState, setVoiceState] = React.useState<VoiceState>(() => getVoiceState());
  const [voiceError, setVoiceError] = React.useState("");
  const busy = React.useRef(false);
  const settingsRef = React.useRef(settings);
  const messagesRef = React.useRef(messages);
  const sendRef = React.useRef<(t: string, o?: { fromVoice?: boolean }) => Promise<void>>(async () => undefined);
  const voiceErrorTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  React.useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);

  React.useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  // ---------------- carregar ----------------
  React.useEffect(() => {
    (async () => {
      const s = await loadSettings();
      const h = await loadHistory();
      setSettings(s);
      const now = Date.now();
      const hi = h.map((m) => ({ id: uid(), role: m.role, text: m.text, t: m.t, quiet: now - m.t > 1000 * 60 * 60 * 6 }));
      setMessages(hi.length ? hi : [{ id: uid(), role: "musa", text: WELCOME, t: now }]);
      setReady(true);
    })();
  }, []);

  const persist = React.useCallback((msgs: UiMsg[]) => {
    saveHistory(msgs.filter((m) => m.role !== "sistema").map((m) => ({ role: m.role as "user" | "musa", text: m.text, t: m.t })));
  }, []);

  // ---------------- clima ----------------
  const refreshWeather = React.useCallback(async () => {
    const w = await getWeather(settingsRef.current.useWeather);
    setWeather(w);
    broadcastToPet({ type: "env", temp: w.temp, night: w.night, hour: w.hour, weather: w.weather });
  }, []);

  React.useEffect(() => {
    if (!ready) return;
    refreshWeather();
    const t = setInterval(refreshWeather, 20 * 60 * 1000);
    return () => clearInterval(t);
  }, [ready, refreshWeather]);

  React.useEffect(() => {
    if (!ready) return;
    refreshWeather();
  }, [settings.useWeather, ready, refreshWeather]);

  // ---------------- envio de mensagens ----------------
  const send = async (text: string, opts?: { fromVoice?: boolean }) => {
    const t = text.trim();
    if (!t || busy.current) return;
    const s = settingsRef.current;
    const userMsg: UiMsg = { id: uid(), role: "user", text: t, t: Date.now() };
    const msgs: UiMsg[] = [...messagesRef.current, userMsg];
    setMessages(msgs);
    persist(msgs);

    const cmd = parseCommand(t);
    if (cmd) broadcastToPet(cmd.message);

    busy.current = true;
    setThinking(true);
    const streamId = uid();
    let streamed = false;
    const history: ChatMsg[] = msgs
      .filter((m) => m.role !== "sistema" && !m.quiet)
      .slice(-12)
      .map((m) => ({ role: m.role as "user" | "musa", text: m.text }));

    try {
      const system = systemPrompt(s.mood, { userName: s.userName, temp: weather?.temp ?? null, hour: weather?.hour });
      const res = await askMusa({
        system,
        messages: history,
        mood: s.mood,
        onToken: (partial) => {
          const clean = partial.trim();
          if (!clean) return;
          streamed = true;
          setMessages((prev) => {
            const idx = prev.findIndex((m) => m.id === streamId);
            if (idx >= 0) {
              const n = [...prev];
              n[idx] = { ...n[idx], text: clean };
              return n;
            }
            return [...prev, { id: streamId, role: "musa" as const, text: clean, t: Date.now() }];
          });
        },
      });
      setEngine(res.engine === "local" ? "Offline (no celular)" : res.engine === "server" ? "Online (seu servidor)" : "Online (Gemini)");
      setMessages((prev) => {
        let n: UiMsg[];
        const idx = prev.findIndex((m) => m.id === streamId);
        if (idx >= 0) {
          n = [...prev];
          n[idx] = { ...n[idx], text: res.text, t: Date.now() };
        } else {
          n = [...prev, { id: streamId, role: "musa" as const, text: res.text, t: Date.now() }];
        }
        persist(n);
        return n;
      });
      sendChatBubble(res.text, res.engine === "local" ? "" : "feliz");
      void streamed;
      const shouldSpeak = s.voiceEnabled && (opts?.fromVoice === true || getVoiceState() === "escutando" || settingsRef.current.voiceContinuous);
      if (shouldSpeak) {
        void speakText(res.text);
      }
    } catch (e) {
      const err = e instanceof Error ? e.message : String(e);
      const friendly =
        /Nenhuma IA online configurada/.test(err)
          ? "Ainda não configurei minha IA online. Cola uma chave do Gemini em Configurações (ou baixa o modelo offline) 💜"
          : /Modelo offline|não baixado|indisponível/.test(err)
            ? "Não tenho internet e o modelo offline ainda não está pronto. Baixa ele em Configurações 🖤"
            : `Deu ruim aqui: ${err}`;
      setMessages((prev) => {
        let n: UiMsg[];
        const idx = prev.findIndex((m) => m.id === streamId);
        if (idx >= 0) {
          n = [...prev];
          n[idx] = { ...n[idx], text: friendly, err: true, t: Date.now() };
        } else {
          n = [...prev, { id: streamId, role: "musa" as const, text: friendly, t: Date.now(), err: true }];
        }
        persist(n);
        return n;
      });
      sendChatBubble(cmd ? "" : friendly);
    } finally {
      busy.current = false;
      setThinking(false);
    }
  };

  React.useEffect(() => {
    sendRef.current = send;
  }, [send]);

  // ---------------- voz: microfone + fala ----------------
  useMusaVoice({
    onFinal: (text) => {
      void sendRef.current(text, { fromVoice: true });
    },
    onError: (msg) => {
      if (!msg) return;
      setVoiceError(msg);
      if (voiceErrorTimer.current) clearTimeout(voiceErrorTimer.current);
      voiceErrorTimer.current = setTimeout(() => setVoiceError(""), 6000);
    },
    onState: (s) => {
      setVoiceState(s);
      if (s === "escutando") setVoiceError("");
    },
  });

  const startVoice = React.useCallback(async () => {
    if (!voiceSupported()) {
      setVoiceError("Voz não disponível neste aparelho.");
      return;
    }
    setVoiceError("");
    const ok = await startListening();
    if (!ok) {
      setVoiceError("Permissão do microfone negada. Libere o microfone nas configurações do app 💜");
      setListening(false);
    }
  }, []);

  const stopVoice = React.useCallback(async () => {
    await stopSpeaking();
    stopListening();
    setVoiceState(getVoiceState());
  }, []);

  const toggleVoice = React.useCallback(async () => {
    if (getVoiceState() !== "parado") {
      await stopVoice();
    } else {
      await startVoice();
    }
  }, [startVoice, stopVoice]);

  const quickCommand = React.useCallback((action: string) => {
    sendCommand(action);
    setMessages((prev) => [...prev, { id: uid(), role: "sistema", text: `→ ${action}`.replace("→ ", ""), t: Date.now() }]);
  }, []);

  const clearChat = React.useCallback(async () => {
    const n = [{ id: uid(), role: "musa" as const, text: WELCOME, t: Date.now() }];
    setMessages(n);
    await persist(n);
  }, [persist]);

  const update = React.useCallback(async (patch: Partial<Settings>) => {
    const s = await saveSettings(patch);
    setSettings(s);
  }, []);

  // ---------------- eventos vindos da tela da Musa ----------------
  const handlePetEvent = React.useCallback((e: MusaPetEvent) => {
    setLastEvent(e);
    if (e.type === "doubletap") {
      void startListening().catch(() => undefined);
    }
    if (e.type === "speak" && e.text) {
      setMessages((prev) => {
        const last = prev[prev.length - 1];
        if (last && last.role === "musa" && last.text === e.text) return prev;
        return [...prev, { id: uid(), role: "musa", text: e.text!, t: Date.now() }];
      });
    }
  }, []);

  // ---------------- conversa espontânea (só quando ela está flutuando) ----------------
  const appState = React.useRef<AppStateStatus>((AppState.currentState ?? "active") as AppStateStatus);
  React.useEffect(() => {
    const sub = AppState.addEventListener("change", (s) => { appState.current = s; });
    return () => sub.remove();
  }, []);
  React.useEffect(() => {
    if (!ready || !settings.localEngine) return;
    let i = 0;
    const timer = setInterval(() => {
      if (appState.current !== "background") return;
      const line = i === 0 ? greetingFor() : SPONTANEOUS[Math.floor(Math.random() * SPONTANEOUS.length)];
      i++;
      sendChatBubble(line);
    }, 4 * 60 * 1000);
    return () => clearInterval(timer);
  }, [ready, settings.localEngine]);

  const value: MusaState = {
    ready, settings, update, messages, thinking, send, quickCommand, clearChat,
    weather, refreshWeather, engine, lastEvent, handlePetEvent,
    voiceState, voiceError, voiceSupported: voiceSupported(), toggleVoice, startVoice, stopVoice,
  };

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useMusa(): MusaState {
  const v = React.useContext(Ctx);
  if (!v) throw new Error("useMusa fora do MusaProvider");
  return v;
}
