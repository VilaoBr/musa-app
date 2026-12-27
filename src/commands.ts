/**
 * Entende o que o usuário quer que a Musa faça na tela ("dança", "dorme", "vem cá"...)
 * e converte para o comando que a engine (pet.js) entende.
 */
import type { MusaPetMessage } from "../modules/overlay-pet/src/OverlayPet.types";

const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[.!?,;:]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

type Rule = { words: string[]; action: string; text?: string };

// Ordem importa: as regras mais específicas vêm antes
const RULES: Rule[] = [
  { words: ["troca de roupa", "trocar de roupa", "muda de roupa", "mudar de roupa", "outra roupa", "roupa nova"], action: "outfit" },
  { words: ["coloca pijama", "de pijama", "pijama"], action: "outfit:pijama" },
  { words: ["roupa de calor", "de calor", "short"], action: "outfit:calor" },
  { words: ["roupa de frio", "casaco", "cachecol", "gorro"], action: "outfit:frio" },
  { words: ["roupa casual", "casual"], action: "outfit:casual" },
  { words: ["roupa padrao", "volta pra roupa"], action: "outfit:padrao" },
  { words: ["boa noite", "dorme", "dormir", "vai dormir", "bate um soninho"], action: "dorme" },
  { words: ["bom dia", "acorda", "acordar"], action: "acorda" },
  { words: ["danca", "dança", "dançar", "dancar", "baila"], action: "dança" },
  { words: ["gira", "rodopia"], action: "gira" },
  { words: ["pula", "pular", "pulinho"], action: "pula" },
  { words: ["abraco", "abraço", "abraçar", "abraco virtual"], action: "abraço" },
  { words: ["carinho"], action: "abraço" },
  { words: ["senta", "sentar"], action: "senta" },
  { words: ["vem ca", "vem cá", "vem", "venha"], action: "vem" },
  { words: ["passeia", "anda", "caminha", "passear", "anda ai"], action: "anda" },
  { words: ["some", "esconde", "some da tela"], action: "some" },
  { words: ["aparece", "volta pra tela"], action: "aparece" },
  { words: ["fica quieta", "para", "parar", "quieta"], action: "para" },
  { words: ["sorri", "sorria", "sorriso"], action: "sorri" },
  { words: ["hobby", "que hobby", "o que voce ta fazendo"], action: "hobby" },
];

export type ParsedCommand = { message: MusaPetMessage; label: string } | null;

export function parseCommand(raw: string): ParsedCommand {
  const t = norm(raw);
  if (!t || t.length > 48) return null;
  for (const r of RULES) {
    for (const w of r.words) {
      const wn = norm(w);
      const hit = wn.includes(" ") ? t.includes(wn) : new RegExp(`(^| )${wn}( |$)`).test(t);
      if (hit) {
        return {
          message: { type: "command", action: r.action },
          label: r.action,
        };
      }
    }
  }
  // "diz/fala <texto>"
  const m = t.match(/^(diz|fala|diga|fale) (.+)$/);
  if (m) return { message: { type: "command", action: "diz", text: raw.trim().replace(/^(diz|fala|diga|fale)\s+/i, "") }, label: "diz" };
  return null;
}

/** Comandos rápidos mostrados como botões no chat */
export const QUICK_COMMANDS: { label: string; action: string }[] = [
  { label: "Dança 💃", action: "dança" },
  { label: "Vem cá", action: "vem" },
  { label: "Abraço", action: "abraço" },
  { label: "Pula", action: "pula" },
  { label: "Pijama", action: "outfit:pijama" },
  { label: "Troca de roupa", action: "outfit" },
  { label: "Dorme 🌙", action: "dorme" },
  { label: "Acorda", action: "acorda" },
  { label: "Some", action: "some" },
];
