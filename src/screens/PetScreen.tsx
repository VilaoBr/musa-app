import * as React from "react";
import { Alert, AppState, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import OverlayPetView from "../../modules/overlay-pet/src/OverlayPetView";
import {
  hasOverlayPermission, isPetRunning, overlayAvailable, requestOverlayPermission, startPet, stopPet,
} from "../../modules/overlay-pet/src/OverlayPetModule";
import { broadcastToPet, getLastEnv, onPetMessage, petConfig } from "../petBus";
import { useMusa } from "../MusaContext";
import { colors, radius } from "../theme";
import type { MusaPetEvent, MusaPetMessage } from "../../modules/overlay-pet/src/OverlayPet.types";

export default function PetScreen() {
  const { settings, update, handlePetEvent, weather, voiceState } = useMusa();
  const [floating, setFloating] = React.useState(isPetRunning());
  const [mood, setMood] = React.useState("neutra");
  const [outfit, setOutfit] = React.useState("padrao");
  const [outbox, setOutbox] = React.useState<MusaPetMessage[]>([]);
  const initialConfig = React.useMemo(
    () => ({ type: "config", style: settings.petStyle, size: settings.petSize }),
    // só a configuração inicial; mudanças depois vão pelo outbox
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  // recebe mensagens do app (chat/comandos/clima) e repassa para o WebView
  React.useEffect(() => {
    queueMicrotask(() => {
      const env = getLastEnv();
      if (env) setOutbox([env]);
    });
    const off = onPetMessage((m) => setOutbox((o) => [...o.slice(-30), m]));
    return off;
  }, []);

  // atualiza o estado "flutuando" quando o app volta ao primeiro plano
  React.useEffect(() => {
    const sub = AppState.addEventListener("change", (s) => {
      if (s === "active") setFloating(isPetRunning());
    });
    return () => sub.remove();
  }, []);

  const onEvent = React.useCallback((e: MusaPetEvent) => {
    if (e.type === "mood" && e.mood) setMood(e.mood);
    if (e.type === "outfit" && e.outfit) setOutfit(e.outfit);
    handlePetEvent(e);
  }, [handlePetEvent]);

  const toggleFloat = async () => {
    if (Platform.OS !== "android" || !overlayAvailable) {
      Alert.alert("Só no Android", "A Musa flutuante funciona no app Android instalado.");
      return;
    }
    if (floating) {
      stopPet();
      setFloating(false);
      return;
    }
    if (!hasOverlayPermission()) {
      Alert.alert(
        "Permissão necessária",
        "Para a Musa aparecer por cima dos outros apps, permita \"Exibir sobre outros apps\" nas configurações.",
        [
          { text: "Agora não", style: "cancel" },
          { text: "Abrir", onPress: () => requestOverlayPermission() },
        ]
      );
      return;
    }
    const ok = startPet({ type: "config", style: settings.petStyle, size: settings.petSize });
    setFloating(ok);
    if (ok) await update({ overlayEnabled: true });
  };

  const setSize = (delta: number) => {
    const size = Math.min(0.7, Math.max(0.24, Math.round((settings.petSize + delta) * 100) / 100));
    update({ petSize: size });
    broadcastToPet(petConfig(settings.petStyle, size));
  };

  const setStyle = (style: "fiel" | "chibi") => {
    update({ petStyle: style });
    broadcastToPet(petConfig(style, settings.petSize));
  };

  return (
    <View style={styles.root}>
      <View style={styles.stage}>
        <OverlayPetView
          style={StyleSheet.absoluteFill}
          config={initialConfig}
          outbox={outbox}
          onEvent={onEvent}
        />
        <View pointerEvents="none" style={styles.status}>
          <Text style={styles.statusText}>
            humor: {mood} · roupa: {outfit}{voiceState !== "parado" ? ` · ${voiceState === "escutando" ? "👂 escutando" : "💬 falando"}` : ""}
            {typeof weather?.temp === "number" ? ` · ${Math.round(weather.temp)}°C` : ""}
          </Text>
        </View>
      </View>

      <View style={styles.panel}>
        <Pressable onPress={toggleFloat} style={({ pressed }) => [styles.floatBtn, floating && { backgroundColor: colors.bad }, pressed && { opacity: 0.8 }]}>
          <Text style={styles.floatText}>{floating ? "Tirar da tela" : "Deixar ela flutuando na tela 🪟"}</Text>
        </Pressable>
        <Text style={styles.tip}>
          Toque = carinho · toque 2x = conversar · segure = aperto · arraste = leva ela · passe o dedo = faz carinho
        </Text>
        <View style={styles.row}>
          <Text style={styles.label}>Tamanho</Text>
          <View style={styles.stepper}>
            <Pressable onPress={() => setSize(-0.04)} style={styles.step}><Text style={styles.stepText}>−</Text></Pressable>
            <Text style={styles.value}>{Math.round(settings.petSize * 100)}%</Text>
            <Pressable onPress={() => setSize(0.04)} style={styles.step}><Text style={styles.stepText}>+</Text></Pressable>
          </View>
        </View>
        <View style={styles.row}>
          <Text style={styles.label}>Estilo</Text>
          <View style={{ flexDirection: "row", gap: 8 }}>
            <Pressable onPress={() => setStyle("fiel")} style={[styles.styleBtn, settings.petStyle === "fiel" && styles.styleActive]}>
              <Text style={styles.styleText}>Fiel</Text>
            </Pressable>
            <Pressable onPress={() => setStyle("chibi")} style={[styles.styleBtn, settings.petStyle === "chibi" && styles.styleActive]}>
              <Text style={styles.styleText}>Chibi</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  stage: { flex: 1, backgroundColor: colors.bg },
  status: { position: "absolute", top: 8, alignSelf: "center", backgroundColor: "rgba(36,32,53,0.85)", paddingHorizontal: 12, paddingVertical: 5, borderRadius: 999 },
  statusText: { color: colors.textDim, fontSize: 12 },
  panel: { padding: 14, gap: 10, backgroundColor: colors.bgSoft, borderTopWidth: 1, borderTopColor: colors.border },
  floatBtn: { backgroundColor: colors.accent, borderRadius: radius.md, paddingVertical: 13, alignItems: "center" },
  floatText: { color: "#fff", fontWeight: "800", fontSize: 15 },
  tip: { color: colors.textDim, fontSize: 12.5, lineHeight: 17, textAlign: "center" },
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  label: { color: colors.text, fontWeight: "600", fontSize: 14 },
  stepper: { flexDirection: "row", alignItems: "center", gap: 10 },
  step: { width: 36, height: 36, borderRadius: 18, backgroundColor: colors.cardSoft, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: colors.border },
  stepText: { color: colors.text, fontSize: 20, fontWeight: "700" },
  value: { color: colors.text, width: 44, textAlign: "center", fontWeight: "700" },
  styleBtn: { paddingHorizontal: 16, paddingVertical: 8, borderRadius: 999, backgroundColor: colors.cardSoft, borderWidth: 1, borderColor: colors.border },
  styleActive: { backgroundColor: colors.accent, borderColor: colors.accent },
  styleText: { color: "#fff", fontWeight: "700" },
});
