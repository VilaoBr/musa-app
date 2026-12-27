import { Platform } from "react-native";
import { requireOptionalNativeModule } from "expo";
import type { MusaPetMessage, ScreenInfo } from "./OverlayPet.types";

type OverlayPetNative = {
  hasPermission(): boolean;
  isRunning(): boolean;
  requestPermission(): boolean;
  openBatterySettings(): boolean;
  start(config?: string): boolean;
  stop(): boolean;
  send(json: string): boolean;
  setSize(size: number, style: string | null): boolean;
  screenInfo(): ScreenInfo;
};

const Native = Platform.OS === "android"
  ? requireOptionalNativeModule<OverlayPetNative>("OverlayPet")
  : null;

/** true quando o app tem a tela de compilação certa (Android com o módulo incluído) */
export const overlayAvailable = Native != null;

export function hasOverlayPermission(): boolean {
  try { return Native?.hasPermission() ?? false; } catch { return false; }
}

export function isPetRunning(): boolean {
  try { return Native?.isRunning() ?? false; } catch { return false; }
}

export function requestOverlayPermission(): void {
  Native?.requestPermission();
}

export function openBatterySettings(): void {
  Native?.openBatterySettings();
}

export function startPet(config?: MusaPetMessage): boolean {
  try { return Native?.start(config ? JSON.stringify(config) : undefined) ?? false; } catch { return false; }
}

export function stopPet(): boolean {
  try { return Native?.stop() ?? false; } catch { return false; }
}

export function sendToPet(msg: MusaPetMessage): boolean {
  try { return Native?.send(JSON.stringify(msg)) ?? false; } catch { return false; }
}

export function setPetSize(size: number, style: string | null): void {
  try { Native?.setSize(size, style); } catch { /* ignora */ }
}

export function screenInfo(): ScreenInfo {
  try {
    return Native?.screenInfo() ?? { w: 360, h: 760, dpr: 2 };
  } catch {
    return { w: 360, h: 760, dpr: 2 };
  }
}
