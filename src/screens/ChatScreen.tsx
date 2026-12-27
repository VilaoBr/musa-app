import * as React from "react";
import {
  ActivityIndicator, FlatList, Image, KeyboardAvoidingView, Platform, Pressable,
  ScrollView, StyleSheet, Text, TextInput, View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useMusa } from "../MusaContext";
import { QUICK_COMMANDS } from "../commands";
import { MOODS } from "../persona";
import { colors, radius } from "../theme";
import { Chip } from "../components/ui";

const AVATAR = require("../../assets/pet/retrato.png");

export default function ChatScreen() {
  const {
    messages, thinking, send, quickCommand, engine, settings, update,
    voiceState, voiceError, voiceSupported, toggleVoice,
  } = useMusa();
  const [text, setText] = React.useState("");
  const listRef = React.useRef<FlatList>(null);
  const [pulseOn, setPulseOn] = React.useState(false);

  React.useEffect(() => {
    if (voiceState !== "escutando") {
      queueMicrotask(() => setPulseOn(false));
      return;
    }
    const id = setInterval(() => setPulseOn((v) => !v), 550);
    return () => clearInterval(id);
  }, [voiceState]);

  const submit = () => {
    const t = text.trim();
    if (!t) return;
    setText("");
    send(t);
  };

  const listening = voiceState === "escutando";
  const speaking = voiceState === "falando";
  const voiceHint = listening
    ? "Tô te ouvindo, vida… fala comigo 💜"
    : speaking
      ? "Musa tá falando… toca no mic pra interromper"
      : voiceSupported
        ? "Toca no mic e fala comigo"
        : "Voz não disponível neste aparelho";

  const thinkingBubble = thinking ? (
    <View style={[styles.bubble, styles.bubbleMusa, { flexDirection: "row", alignItems: "center", gap: 8, alignSelf: "flex-start" }]}>
      <ActivityIndicator size="small" color={colors.heart} />
      <Text style={styles.bubbleText}>Musa tá digitando…</Text>
    </View>
  ) : <></>;

  return (
    <KeyboardAvoidingView
      style={{ flex: 1 }}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
      keyboardVerticalOffset={90}
    >
      <View style={styles.header}>
        <Image source={AVATAR} style={styles.avatar} />
        <View style={{ flex: 1 }}>
          <Text style={styles.name}>Musa</Text>
          <Text style={styles.sub}>Sua companheira digital · {engine}</Text>
        </View>
      </View>

      <View style={styles.moods}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingHorizontal: 16 }}>
          {MOODS.map((m) => (
            <Chip key={m.id} label={m.label} active={settings.mood === m.id} onPress={() => update({ mood: m.id })} />
          ))}
        </ScrollView>
      </View>

      <FlatList
        ref={listRef}
        data={messages}
        keyExtractor={(m) => m.id}
        contentContainerStyle={{ padding: 16, gap: 10, paddingBottom: 24 }}
        onContentSizeChange={() => listRef.current?.scrollToEnd({ animated: true })}
        renderItem={({ item }) => {
          if (item.role === "sistema") {
            return <Text style={styles.system}>Musa recebeu o comando: {item.text}</Text>;
          }
          const mine = item.role === "user";
          return (
            <View style={[styles.bubbleWrap, mine ? { alignItems: "flex-end" } : { alignItems: "flex-start" }]}>
              <View style={[styles.bubble, mine ? styles.bubbleUser : styles.bubbleMusa, item.err && { borderColor: colors.bad, borderWidth: 1 }]}>
                <Text style={styles.bubbleText}>{item.text}</Text>
              </View>
            </View>
          );
        }}
        ListFooterComponent={thinkingBubble}
      />

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ gap: 8, paddingHorizontal: 16, paddingBottom: 8 }}
      >
        {QUICK_COMMANDS.map((c) => (
          <Chip key={c.action} label={c.label} onPress={() => quickCommand(c.action)} />
        ))}
      </ScrollView>

      <View style={styles.voiceRow}>
        <Text style={[styles.voiceHint, (listening || speaking) && { color: colors.accent }]}>{voiceHint}</Text>
        {voiceError ? <Text style={styles.voiceError}>{voiceError}</Text> : null}
      </View>

      <View style={styles.inputBar}>
        <View style={{ transform: [{ scale: pulseOn ? 1.14 : 1 }] }}>
          <Pressable
            onPress={() => void toggleVoice()}
            disabled={!voiceSupported}
            style={({ pressed }) => [
              styles.micBtn,
              listening && styles.micListening,
              speaking && styles.micSpeaking,
              !voiceSupported && { opacity: 0.4 },
              pressed && { opacity: 0.75 },
            ]}
            accessibilityLabel={listening || speaking ? "Parar voz" : "Falar com a Musa"}
          >
            <Ionicons name={listening ? "mic" : speaking ? "volume-high" : "mic-outline"} size={22} color="#fff" />
          </Pressable>
        </View>
        <TextInput
          style={styles.input}
          placeholder="Fala comigo, vida…"
          placeholderTextColor={colors.textDim}
          value={text}
          onChangeText={setText}
          onSubmitEditing={submit}
          returnKeyType="send"
          multiline
        />
        <Pressable onPress={submit} style={({ pressed }) => [styles.sendBtn, pressed && { opacity: 0.7 }]}>
          <Text style={{ color: "#fff", fontSize: 18, fontWeight: "800" }}>➤</Text>
        </Pressable>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingTop: 8, paddingBottom: 10 },
  avatar: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.cardSoft, borderWidth: 2, borderColor: colors.accent },
  name: { color: colors.text, fontSize: 19, fontWeight: "800" },
  sub: { color: colors.textDim, fontSize: 12.5 },
  moods: { paddingBottom: 10 },
  system: { color: colors.textDim, fontSize: 12, textAlign: "center", fontStyle: "italic" },
  bubbleWrap: { width: "100%" },
  bubble: { maxWidth: "84%", paddingHorizontal: 14, paddingVertical: 10, borderRadius: radius.lg },
  bubbleMusa: { backgroundColor: colors.musa, borderBottomLeftRadius: 6 },
  bubbleUser: { backgroundColor: colors.user, borderBottomRightRadius: 6 },
  bubbleText: { color: colors.text, fontSize: 15.5, lineHeight: 21 },
  voiceRow: { paddingHorizontal: 16, paddingBottom: 6, gap: 2 },
  voiceHint: { color: colors.textDim, fontSize: 12.5, fontWeight: "700" },
  voiceError: { color: colors.bad, fontSize: 12.5 },
  inputBar: {
    flexDirection: "row", alignItems: "flex-end", gap: 10, paddingHorizontal: 12, paddingTop: 8, paddingBottom: 10,
    backgroundColor: colors.bgSoft, borderTopWidth: 1, borderTopColor: colors.border,
  },
  input: {
    flex: 1, minHeight: 44, maxHeight: 120, backgroundColor: colors.card, color: colors.text,
    borderRadius: radius.lg, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 12, fontSize: 15.5,
    borderWidth: 1, borderColor: colors.border,
  },
  micBtn: { width: 46, height: 46, borderRadius: 23, backgroundColor: colors.cardSoft, borderWidth: 1, borderColor: colors.border, alignItems: "center", justifyContent: "center" },
  micListening: { backgroundColor: colors.accent, borderColor: colors.accent },
  micSpeaking: { backgroundColor: colors.heart, borderColor: colors.heart },
  sendBtn: { width: 46, height: 46, borderRadius: 23, backgroundColor: colors.user, alignItems: "center", justifyContent: "center" },
});
