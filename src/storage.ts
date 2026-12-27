import AsyncStorage from "@react-native-async-storage/async-storage";
import * as SecureStore from "expo-secure-store";
import type { Mood } from "./persona";

export type AIMode = "auto" | "online" | "offline";
export type ModelId = "qwen0.5b" | "qwen1.5b" | "qwen3b";
export type PetStyle = "fiel" | "chibi";

export type Settings = {
  userName: string;
  mood: Mood;
  aiMode: AIMode;
  geminiModel: string;
  serverUrl: string;
  offlineModel: ModelId;
  overlayEnabled: boolean;
  petSize: number;
  petStyle: PetStyle;
  useWeather: boolean;
  localEngine: boolean; // true = ela pode puxar conversa sozinha na tela
  voiceEnabled: boolean; // true = ela fala as respostas em voz alta
  voiceRate: number; // velocidade da fala (0.8 a 1.25)
  voiceContinuous: boolean; // true = conversa contínua, mãos livres
};

export const DEFAULTS: Settings = {
  userName: "vida",
  mood: "muse",
  aiMode: "auto",
  geminiModel: "gemini-2.5-flash",
  serverUrl: "",
  offlineModel: "qwen1.5b",
  overlayEnabled: false,
  petSize: 0.42,
  petStyle: "fiel",
  useWeather: true,
  localEngine: true,
  voiceEnabled: true,
  voiceRate: 1,
  voiceContinuous: false,
};

const KEY_SETTINGS = "musa:settings:v1";
const KEY_HISTORY = "musa:history:v1";
const SECURE_GEMINI = "musa_gemini_key";
const SECURE_SERVER_TOKEN = "musa_server_token";

let cache: Settings | null = null;

export async function loadSettings(): Promise<Settings> {
  if (cache) return cache;
  try {
    const raw = await AsyncStorage.getItem(KEY_SETTINGS);
    cache = raw ? { ...DEFAULTS, ...JSON.parse(raw) } : { ...DEFAULTS };
  } catch {
    cache = { ...DEFAULTS };
  }
  return cache ?? { ...DEFAULTS };
}

export function getSettingsSync(): Settings {
  return cache ?? { ...DEFAULTS };
}

export async function saveSettings(patch: Partial<Settings>): Promise<Settings> {
  const cur = await loadSettings();
  cache = { ...cur, ...patch };
  await AsyncStorage.setItem(KEY_SETTINGS, JSON.stringify(cache));
  return cache;
}

// ---------------- chaves (armazenamento seguro) ----------------

async function secureGet(key: string): Promise<string> {
  try {
    return (await SecureStore.getItemAsync(key)) ?? "";
  } catch {
    return "";
  }
}

async function secureSet(key: string, value: string): Promise<void> {
  try {
    if (value) await SecureStore.setItemAsync(key, value);
    else await SecureStore.deleteItemAsync(key);
  } catch {
    /* ignora */
  }
}

export const getGeminiKey = () => secureGet(SECURE_GEMINI);
export const setGeminiKey = (v: string) => secureSet(SECURE_GEMINI, v.trim());
export const getServerToken = () => secureGet(SECURE_SERVER_TOKEN);
export const setServerToken = (v: string) => secureSet(SECURE_SERVER_TOKEN, v.trim());

// ---------------- histórico do chat ----------------

export async function loadHistory(): Promise<{ role: "user" | "musa"; text: string; t: number }[]> {
  try {
    const raw = await AsyncStorage.getItem(KEY_HISTORY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export async function saveHistory(h: { role: "user" | "musa"; text: string; t: number }[]): Promise<void> {
  try {
    await AsyncStorage.setItem(KEY_HISTORY, JSON.stringify(h.slice(-80)));
  } catch {
    /* ignora */
  }
}
