import * as React from "react";
import { Pressable, StyleSheet, Switch, Text, View, type StyleProp, type ViewStyle } from "react-native";
import { colors, radius } from "../theme";

export function Chip(props: {
  label: string;
  active?: boolean;
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <Pressable
      onPress={props.onPress}
      style={({ pressed }) => [
        styles.chip,
        props.active && styles.chipActive,
        pressed && { opacity: 0.7 },
        props.style,
      ]}
    >
      <Text style={[styles.chipText, props.active && styles.chipTextActive]}>{props.label}</Text>
    </Pressable>
  );
}

export function Section(props: { title: string; children: React.ReactNode; hint?: string }) {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>{props.title}</Text>
      {props.hint ? <Text style={styles.sectionHint}>{props.hint}</Text> : null}
      <View style={styles.sectionBody}>{props.children}</View>
    </View>
  );
}

export function Row(props: {
  label: string;
  sub?: string;
  right?: React.ReactNode;
  onPress?: () => void;
}) {
  const content = (
    <>
      <View style={{ flex: 1 }}>
        <Text style={styles.rowLabel}>{props.label}</Text>
        {props.sub ? <Text style={styles.rowSub}>{props.sub}</Text> : null}
      </View>
      {props.right}
    </>
  );
  if (props.onPress) {
    return (
      <Pressable onPress={props.onPress} style={({ pressed }) => [styles.row, pressed && { opacity: 0.7 }]}>
        {content}
      </Pressable>
    );
  }
  return <View style={styles.row}>{content}</View>;
}

export function Toggle(props: { value: boolean; onChange: (v: boolean) => void }) {
  return (
    <Switch
      value={props.value}
      onValueChange={props.onChange}
      trackColor={{ false: colors.border, true: colors.accent }}
      thumbColor="#fff"
    />
  );
}

export function Segmented<T extends string>(props: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
}) {
  return (
    <View style={styles.seg}>
      {props.options.map((o) => (
        <Pressable
          key={o.value}
          onPress={() => props.onChange(o.value)}
          style={[styles.segItem, props.value === o.value && styles.segItemActive]}
        >
          <Text style={[styles.segText, props.value === o.value && styles.segTextActive]}>{o.label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

export function Button(props: {
  label: string;
  onPress?: () => void;
  kind?: "primary" | "ghost" | "danger";
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <Pressable
      disabled={props.disabled}
      onPress={props.onPress}
      style={({ pressed }) => [
        styles.btn,
        props.kind === "primary" && { backgroundColor: colors.accent },
        props.kind === "danger" && { backgroundColor: colors.bad },
        props.kind === "ghost" && { backgroundColor: colors.cardSoft, borderWidth: 1, borderColor: colors.border },
        props.disabled && { opacity: 0.45 },
        pressed && { opacity: 0.75 },
        props.style,
      ]}
    >
      <Text style={styles.btnText}>{props.label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  chip: {
    paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999,
    backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border,
  },
  chipActive: { backgroundColor: colors.accent, borderColor: colors.accent },
  chipText: { color: colors.textDim, fontSize: 14, fontWeight: "600" },
  chipTextActive: { color: "#fff" },
  section: { marginBottom: 22 },
  sectionTitle: { color: colors.text, fontSize: 13, fontWeight: "800", letterSpacing: 1, textTransform: "uppercase", marginBottom: 4 },
  sectionHint: { color: colors.textDim, fontSize: 13, marginBottom: 8, lineHeight: 18 },
  sectionBody: { backgroundColor: colors.card, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, overflow: "hidden" },
  row: { flexDirection: "row", alignItems: "center", paddingHorizontal: 16, paddingVertical: 14, gap: 12, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  rowLabel: { color: colors.text, fontSize: 15, fontWeight: "600" },
  rowSub: { color: colors.textDim, fontSize: 12.5, marginTop: 2, lineHeight: 17 },
  seg: { flexDirection: "row", backgroundColor: colors.bgSoft, borderRadius: radius.md, padding: 4, gap: 4 },
  segItem: { flex: 1, paddingVertical: 10, borderRadius: radius.md - 4, alignItems: "center" },
  segItemActive: { backgroundColor: colors.cardSoft },
  segText: { color: colors.textDim, fontWeight: "700", fontSize: 13.5 },
  segTextActive: { color: colors.text },
  btn: { paddingVertical: 13, paddingHorizontal: 18, borderRadius: radius.md, alignItems: "center", justifyContent: "center" },
  btnText: { color: "#fff", fontWeight: "700", fontSize: 15 },
});
