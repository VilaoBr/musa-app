import * as React from "react";
import { Platform, StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";
import { requireNativeView } from "expo";
import type { MusaPetEvent, MusaPetMessage } from "./OverlayPet.types";

type NativeProps = {
  config?: string;
  onPetEvent?: (e: { nativeEvent: { json: string } }) => void;
  style?: StyleProp<ViewStyle>;
  ref?: React.Ref<{ receive: (json: string) => void }>;
};

let NativeView: React.ComponentType<NativeProps> | null = null;
if (Platform.OS === "android") {
  try {
    NativeView = requireNativeView<NativeProps>("OverlayPet", "OverlayPetView");
  } catch {
    NativeView = null;
  }
}

export type OverlayPetViewProps = {
  /** Mensagem inicial (normalmente config) enviada quando a página carrega */
  config?: object;
  /** Lista de mensagens (comandos/chat/clima); as novas são entregues em ordem */
  outbox?: MusaPetMessage[];
  onEvent?: (ev: MusaPetEvent) => void;
  style?: StyleProp<ViewStyle>;
};

/** A Musa vivendo dentro do app (Android). No iOS/web mostra um aviso. */
export default function OverlayPetView(props: OverlayPetViewProps) {
  const { config, outbox, onEvent, style } = props;
  const configStr = React.useMemo(() => (config ? JSON.stringify(config) : undefined), [config]);
  const ref = React.useRef<{ receive: (json: string) => void }>(null);
  const sent = React.useRef(0);

  React.useEffect(() => {
    if (!outbox) return;
    // envia só o que é novo (a página recarrega e reenvia tudo, o que é inofensivo)
    for (let i = sent.current; i < outbox.length; i++) {
      try {
        ref.current?.receive(JSON.stringify(outbox[i]));
      } catch {
        /* ignora */
      }
    }
    sent.current = outbox.length;
  }, [outbox]);

  const handle = React.useCallback(
    (e: { nativeEvent: { json: string } }) => {
      try {
        onEvent?.(JSON.parse(e.nativeEvent.json));
      } catch {
        /* ignora */
      }
    },
    [onEvent]
  );

  if (!NativeView) {
    return (
      <View style={[styles.fallback, style]}>
        <Text style={styles.fallbackText}>A Musa animada roda no app Android. 💜</Text>
      </View>
    );
  }
  return <NativeView ref={ref} config={configStr} onPetEvent={handle} style={style} />;
}

const styles = StyleSheet.create({
  fallback: { alignItems: "center", justifyContent: "center", padding: 24 },
  fallbackText: { color: "#cfc6e6", fontSize: 16, textAlign: "center" },
});
