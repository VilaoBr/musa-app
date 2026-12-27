/** Eventos emitidos pelo motor da Musa (assets/musa-pet/pet.js) */
export type MusaPetEvent = {
  type: "ready" | "speak" | "tap" | "doubletap" | "pet" | "drop" | "hardpress" | "fall" |
    "mood" | "hobby" | "outfit" | "env" | "hidden" | "shown" | "listening" | "speaking";
  t?: number;
  text?: string;
  mood?: string;
  affection?: number;
  act?: string;
  outfit?: string;
  hobby?: string;
  kind?: string;
  night?: boolean;
  temp?: number | null;
  active?: boolean;
  [key: string]: unknown;
};

/** Mensagem enviada para a Musa */
export type MusaPetMessage =
  | { type: "command"; action: string; text?: string; outfit?: string; value?: string | number }
  | { type: "env"; temp?: number | null; night?: boolean; hour?: number; weather?: string }
  | { type: "chat"; text: string; kind?: string; mood?: string; action?: string; outfit?: string; actionText?: string }
  | { type: "listening"; active: boolean; text?: string }
  | { type: "speaking"; active: boolean }
  | { type: "config"; style?: "fiel" | "chibi"; size?: number }
  | { type: "close" };

export type ScreenInfo = { w: number; h: number; dpr: number };
