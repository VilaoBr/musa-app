import * as React from "react";
import { Alert, Linking, Platform, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useMusa } from "../MusaContext";
import { Button, Row, Section, Segmented, Toggle } from "../components/ui";
import {
  getGeminiKey, getServerToken, setGeminiKey, setServerToken,
  type AIMode, type ModelId,
} from "../storage";
import { LOCAL_MODELS, cancelDownload, deleteModel, downloadModel, localAvailable, modelStatus } from "../ai/local";
import {
  hasOverlayPermission, openBatterySettings, overlayAvailable, requestOverlayPermission,
} from "../../modules/overlay-pet/src/OverlayPetModule";
import { speakText, voiceSupported } from "../voice";
import { colors, radius } from "../theme";

export default function SettingsScreen() {
  const { settings, update, clearChat } = useMusa();
  const [gemini, setGemini] = React.useState("");
  const [serverToken, setToken] = React.useState("");
  const [perm] = React.useState(hasOverlayPermission());
  const [modelState, setModelState] = React.useState<Record<string, "ok" | "faltando">>({});
  const [progress, setProgress] = React.useState<{ id: ModelId; p: number } | null>(null);

  const refreshModels = React.useCallback(async () => {
    const out: Record<string, "ok" | "faltando"> = {};
    for (const m of LOCAL_MODELS) out[m.id] = await modelStatus(m.id);
    setModelState(out);
  }, []);

  React.useEffect(() => {
    queueMicrotask(() => {
      getGeminiKey().then(setGemini);
      getServerToken().then(setToken);
      void refreshModels();
    });
  }, [refreshModels]);

  const doDownload = async (id: ModelId) => {
    try {
      setProgress({ id, p: 0 });
      await downloadModel(id, (p) => setProgress({ id, p }));
      await refreshModels();
      Alert.alert("Pronto! 💜", "Modelo offline instalado. Ela já funciona sem internet.");
    } catch (e) {
      Alert.alert("Falhou o download", e instanceof Error ? e.message : String(e));
    } finally {
      setProgress(null);
    }
  };

  const remove = (id: ModelId) =>
    Alert.alert("Apagar modelo", "Apagar o arquivo do modelo offline?", [
      { text: "Cancelar", style: "cancel" },
      { text: "Apagar", style: "destructive", onPress: async () => { await deleteModel(id); await refreshModels(); } },
    ]);

  return (
    <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 16, paddingBottom: 60 }} keyboardShouldPersistTaps="handled">
      <Section title="Cérebro da Musa" hint="Escolha quem pensa por ela. No modo automático, ela usa a internet quando dá e cai para o modelo no celular quando não dá.">
        <View style={{ padding: 14 }}>
          <Segmented<AIMode>
            value={settings.aiMode}
            onChange={(v) => update({ aiMode: v })}
            options={[
              { value: "auto", label: "Automático" },
              { value: "online", label: "Online" },
              { value: "offline", label: "Offline" },
            ]}
          />
        </View>
      </Section>

      <Section title="IA online (Google Gemini)" hint="Crie uma chave grátis no Google AI Studio. Ela fica guardada com segurança só no seu celular.">
        <View style={{ padding: 14, gap: 10 }}>
          <TextInput
            style={styles.input}
            placeholder="Cole sua chave (AIza…)"
            placeholderTextColor={colors.textDim}
            value={gemini}
            onChangeText={setGemini}
            onBlur={() => setGeminiKey(gemini)}
            secureTextEntry
            autoCapitalize="none"
          />
          <TextInput
            style={styles.input}
            placeholder="Modelo (ex.: gemini-2.5-flash)"
            placeholderTextColor={colors.textDim}
            value={settings.geminiModel}
            onChangeText={(t) => update({ geminiModel: t })}
            autoCapitalize="none"
          />
          <Button label="Abrir Google AI Studio" kind="ghost" onPress={() => Linking.openURL("https://aistudio.google.com/apikey")} />
        </View>
      </Section>

      <Section title="Ou seu próprio servidor" hint="Opcional: se você publicar a pasta server/ (Docker), coloque o endereço aqui.">
        <View style={{ padding: 14, gap: 10 }}>
          <TextInput
            style={styles.input}
            placeholder="https://musa.seudominio.com"
            placeholderTextColor={colors.textDim}
            value={settings.serverUrl}
            onChangeText={(t) => update({ serverUrl: t })}
            autoCapitalize="none"
          />
          <TextInput
            style={styles.input}
            placeholder="Senha do servidor (opcional)"
            placeholderTextColor={colors.textDim}
            value={serverToken}
            onChangeText={setToken}
            onBlur={() => setServerToken(serverToken)}
            secureTextEntry
            autoCapitalize="none"
          />
        </View>
      </Section>

      <Section
        title="IA offline (no celular)"
        hint={localAvailable() ? "Roda 100% no aparelho, sem internet. Baixe um modelo (precisa de Wi-Fi)." : "Disponível no app Android instalado (APK)."}
      >
        {LOCAL_MODELS.map((m) => {
          const ok = modelState[m.id] === "ok";
          const dl = progress?.id === m.id;
          const selected = settings.offlineModel === m.id;
          return (
            <Row
              key={m.id}
              label={`${m.label} · ${m.size}`}
              sub={dl ? `Baixando… ${Math.round(progress!.p * 100)}%` : ok ? (selected ? "Selecionado ✓" : "Baixado") : "Qwen2.5-Instruct (GGUF)"}
              right={
                dl ? (
                  <Button label="Parar" kind="danger" onPress={cancelDownload} style={{ paddingVertical: 8, paddingHorizontal: 12 }} />
                ) : ok ? (
                  selected ? null : <Button label="Usar" kind="ghost" onPress={() => update({ offlineModel: m.id })} style={{ paddingVertical: 8, paddingHorizontal: 12 }} />
                ) : (
                  <Button label="Baixar" kind="primary" onPress={() => doDownload(m.id)} disabled={!!progress || !localAvailable()} style={{ paddingVertical: 8, paddingHorizontal: 12 }} />
                )
              }
            />
          );
        })}
        <Row
          label="Apagar modelos baixados"
          sub="Libera espaço no celular"
          onPress={() => remove(settings.offlineModel)}
        />
      </Section>

      <Section title="Musa na tela do celular" hint="Ela fica flutuando por cima dos outros apps, como um bichinho de verdade.">
        <Row
          label="Permissão “Exibir sobre outros apps”"
          sub={perm ? "Liberada ✓" : "Necessária para ela aparecer na tela"}
          right={<Button label={perm ? "Ok" : "Permitir"} kind={perm ? "ghost" : "primary"} onPress={() => { requestOverlayPermission(); }} style={{ paddingVertical: 8, paddingHorizontal: 14 }} />}
        />
        {Platform.OS === "android" && overlayAvailable ? null : (
          <Row label="Indisponível aqui" sub="Só no app Android" />
        )}
        <Row label="Bateria sem limites" sub="Evita o celular matar ela quando está na tela" onPress={openBatterySettings} />
        <Row
          label="Conversa espontânea"
          sub="Ela comenta sozinha enquanto você usa outros apps"
          right={<Toggle value={settings.localEngine} onChange={(v) => update({ localEngine: v })} />}
        />
        <Row
          label="Ela sente o clima"
          sub="Usa sua localização aproximada (Open-Meteo). Calor, frio e pijama à noite."
          right={<Toggle value={settings.useWeather} onChange={(v) => update({ useWeather: v })} />}
        />
      </Section>

      <Section title="Voz da Musa" hint="Ela escuta pelo microfone (mão na orelha enquanto você fala) e responde falando. Precisa de permissão de microfone no Android.">
        <Row
          label="Ela fala as respostas"
          sub={voiceSupported() ? "Liga/desliga a voz dela" : "Não disponível neste aparelho"}
          right={<Toggle value={settings.voiceEnabled} onChange={(v) => update({ voiceEnabled: v })} />}
        />
        <Row
          label="Conversa contínua"
          sub="Depois que ela fala, ela já volta a escutar (mãos livres)"
          right={<Toggle value={settings.voiceContinuous} onChange={(v) => update({ voiceContinuous: v })} />}
        />
        <View style={{ padding: 14, gap: 10 }}>
          <Text style={styles.label}>Velocidade da fala dela</Text>
          <Segmented
            value={String(settings.voiceRate)}
            onChange={(v) => update({ voiceRate: Number(v) })}
            options={[
              { value: "0.85", label: "Calma" },
              { value: "1", label: "Normal" },
              { value: "1.15", label: "Animada" },
            ]}
          />
          <Button
            label="Testar a voz dela"
            kind="ghost"
            disabled={!voiceSupported()}
            onPress={() => void speakText("Oi, vida! Eu sou a Musa. Fala comigo que eu te escuto, ó: mão na orelha.")}
          />
        </View>
      </Section>

      <Section title="Personalidade">
        <View style={{ padding: 14, gap: 10 }}>
          <Text style={styles.label}>Como ela te chama</Text>
          <TextInput
            style={styles.input}
            placeholder="vida"
            placeholderTextColor={colors.textDim}
            value={settings.userName}
            onChangeText={(t) => update({ userName: t })}
          />
        </View>
      </Section>

      <Button label="Apagar histórico do chat" kind="ghost" onPress={clearChat} />
      <Text style={styles.about}>Musa · v1.0 · feita com 💜 por VilaoBr</Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  input: {
    backgroundColor: colors.bgSoft, color: colors.text, borderRadius: radius.md, paddingHorizontal: 14, paddingVertical: 12,
    fontSize: 15, borderWidth: 1, borderColor: colors.border,
  },
  label: { color: colors.text, fontWeight: "600", fontSize: 14 },
  about: { color: colors.textDim, fontSize: 12, textAlign: "center", marginTop: 22 },
});
