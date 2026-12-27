import * as React from "react";
import { ActivityIndicator, Pressable, StatusBar, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { SafeAreaProvider, useSafeAreaInsets } from "react-native-safe-area-context";
import { MusaProvider, useMusa } from "./src/MusaContext";
import ChatScreen from "./src/screens/ChatScreen";
import PetScreen from "./src/screens/PetScreen";
import SettingsScreen from "./src/screens/SettingsScreen";
import { colors } from "./src/theme";

type Tab = "chat" | "musa" | "config";

const TABS: { id: Tab; label: string; icon: keyof typeof Ionicons.glyphMap }[] = [
  { id: "chat", label: "Chat", icon: "chatbubble-ellipses" },
  { id: "musa", label: "Musa", icon: "heart" },
  { id: "config", label: "Config", icon: "settings" },
];

function Shell() {
  const { ready } = useMusa();
  const [tab, setTab] = React.useState<Tab>("chat");
  const insets = useSafeAreaInsets();

  if (!ready) {
    return (
      <View style={[styles.root, styles.center]}>
        <ActivityIndicator color={colors.heart} size="large" />
        <Text style={{ color: colors.textDim, marginTop: 12 }}>Chamando a Musa…</Text>
      </View>
    );
  }

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      {/* a aba Musa fica sempre montada para ela não "acordar" toda hora */}
      <View style={[styles.screen, tab !== "musa" && styles.hidden]} pointerEvents={tab === "musa" ? "auto" : "none"}>
        <PetScreen />
      </View>
      <View style={[styles.screen, tab !== "chat" && styles.hidden]}>
        {tab === "chat" ? <ChatScreen /> : null}
      </View>
      <View style={[styles.screen, tab !== "config" && styles.hidden]}>
        {tab === "config" ? <SettingsScreen /> : null}
      </View>

      <View style={[styles.tabBar, { paddingBottom: Math.max(insets.bottom, 10) }]}>
        {TABS.map((t) => {
          const active = tab === t.id;
          return (
            <Pressable key={t.id} onPress={() => setTab(t.id)} style={styles.tab}>
              <Ionicons name={t.icon} size={22} color={active ? colors.accent : colors.textDim} />
              <Text style={[styles.tabLabel, active && { color: colors.text }]}>{t.label}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <StatusBar barStyle="light-content" />
      <MusaProvider>
        <Shell />
      </MusaProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  center: { alignItems: "center", justifyContent: "center" },
  screen: { flex: 1 },
  hidden: { display: "none" },
  tabBar: {
    flexDirection: "row", backgroundColor: colors.bgSoft, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 10,
  },
  tab: { flex: 1, alignItems: "center", gap: 3 },
  tabLabel: { color: colors.textDim, fontSize: 12, fontWeight: "700" },
});
