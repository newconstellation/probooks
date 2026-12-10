import React, { useMemo, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type ViewStyle,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import Ionicons from "@expo/vector-icons/Ionicons";
import DateTimePicker from "@react-native-community/datetimepicker";
import { colorScheme, colors, radius, space } from "./theme";
import { formatDay, fromISODate, toISODate } from "../lib/dates";
import type { SyncStatus } from "../lib/types";

export type IconName = React.ComponentProps<typeof Ionicons>["name"];

export function Icon({
  name,
  size = 20,
  color = colors.text,
}: {
  name: IconName | string;
  size?: number;
  color?: string;
}) {
  return <Ionicons name={name as IconName} size={size} color={color} />;
}

/** A scrolling page with a large title, like the iPhone's own apps. */
export function Screen({
  title,
  subtitle,
  onSubtitlePress,
  right,
  children,
  scroll = true,
  edges = ["top"],
}: {
  title?: string;
  subtitle?: string;
  onSubtitlePress?: () => void;
  right?: React.ReactNode;
  children: React.ReactNode;
  scroll?: boolean;
  edges?: Array<"top" | "bottom">;
}) {
  const header = title ? (
    <View style={styles.header}>
      <View style={{ flex: 1 }}>
        {subtitle ? (
          <Pressable
            onPress={onSubtitlePress}
            disabled={!onSubtitlePress}
            style={styles.subtitleRow}
            accessibilityRole={onSubtitlePress ? "button" : undefined}
          >
            <Text style={styles.subtitle} numberOfLines={1}>
              {subtitle}
            </Text>
            {onSubtitlePress ? (
              <Icon name="chevron-down" size={14} color={colors.primary} />
            ) : null}
          </Pressable>
        ) : null}
        <Text style={styles.title}>{title}</Text>
      </View>
      {right}
    </View>
  ) : null;

  return (
    <SafeAreaView style={styles.screen} edges={edges}>
      {scroll ? (
        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          automaticallyAdjustKeyboardInsets
        >
          {header}
          {children}
        </ScrollView>
      ) : (
        <View style={[styles.content, { flex: 1 }]}>
          {header}
          {children}
        </View>
      )}
    </SafeAreaView>
  );
}

export function Card({
  children,
  style,
}: {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  return <View style={[styles.card, style]}>{children}</View>;
}

export function SectionTitle({
  children,
  right,
}: {
  children: React.ReactNode;
  right?: React.ReactNode;
}) {
  return (
    <View style={styles.sectionRow}>
      <Text style={styles.sectionTitle}>{children}</Text>
      {right}
    </View>
  );
}

type ButtonKind = "primary" | "secondary" | "ghost" | "danger";

export function Button({
  title,
  onPress,
  kind = "primary",
  icon,
  disabled,
  loading,
  style,
}: {
  title: string;
  onPress: () => void;
  kind?: ButtonKind;
  icon?: IconName;
  disabled?: boolean;
  loading?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const palette = {
    primary: { bg: colors.primary, fg: colors.onPrimary },
    secondary: { bg: colors.primarySoft, fg: colors.primary },
    ghost: { bg: "transparent", fg: colors.primary },
    danger: { bg: colors.dangerSoft, fg: colors.danger },
  }[kind];
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || loading}
      accessibilityRole="button"
      style={({ pressed }) => [
        styles.button,
        {
          backgroundColor: palette.bg,
          opacity: disabled ? 0.45 : pressed ? 0.8 : 1,
        },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={palette.fg} />
      ) : (
        <>
          {icon ? <Icon name={icon} size={20} color={palette.fg} /> : null}
          <Text style={[styles.buttonText, { color: palette.fg }]}>
            {title}
          </Text>
        </>
      )}
    </Pressable>
  );
}

export function Field({
  label,
  hint,
  style,
  ...input
}: TextInputProps & { label: string; hint?: string }) {
  return (
    <View style={[styles.field, style as StyleProp<ViewStyle>]}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        placeholderTextColor={colors.faint}
        style={styles.input}
        {...input}
      />
      {hint ? <Text style={styles.hint}>{hint}</Text> : null}
    </View>
  );
}

/** A labeled row that opens a picker. */
export function SelectField({
  label,
  value,
  placeholder = "Choose",
  onPress,
  hint,
}: {
  label: string;
  value?: string | null;
  placeholder?: string;
  onPress: () => void;
  hint?: string;
}) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <Pressable
        onPress={onPress}
        style={[styles.input, styles.selectInput]}
        accessibilityRole="button"
      >
        <Text
          style={{
            color: value ? colors.text : colors.faint,
            fontSize: 17,
            flex: 1,
          }}
          numberOfLines={1}
        >
          {value || placeholder}
        </Text>
        <Icon name="chevron-forward" size={18} color={colors.faint} />
      </Pressable>
      {hint ? <Text style={styles.hint}>{hint}</Text> : null}
    </View>
  );
}

export function DateField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  const [open, setOpen] = useState(false);
  if (Platform.OS === "ios") {
    return (
      <View style={[styles.field, styles.inlineField]}>
        <Text style={[styles.label, { marginBottom: 0 }]}>{label}</Text>
        <DateTimePicker
          value={fromISODate(value)}
          mode="date"
          display="compact"
          themeVariant={colorScheme}
          onChange={(_, date) => date && onChange(toISODate(date))}
        />
      </View>
    );
  }
  return (
    <>
      <SelectField
        label={label}
        value={formatDay(value)}
        onPress={() => setOpen(true)}
      />
      {open ? (
        <DateTimePicker
          value={fromISODate(value)}
          mode="date"
          onChange={(_, date) => {
            setOpen(false);
            if (date) onChange(toISODate(date));
          }}
        />
      ) : null}
    </>
  );
}

/** "14:30" to a Date today at that time. */
function timeToDate(value: string): Date {
  const [h, m] = value.split(":").map(Number);
  const d = new Date();
  d.setHours(h || 0, m || 0, 0, 0);
  return d;
}

function dateToTime(d: Date): string {
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

/** "2:30 PM" */
export function formatTime(value: string): string {
  return timeToDate(value).toLocaleTimeString([], {
    hour: "numeric",
    minute: "2-digit",
  });
}

/** The time now, rounded to the quarter hour, as "HH:mm". */
export function nowRoundedTime(): string {
  const d = new Date();
  d.setMinutes(Math.round(d.getMinutes() / 15) * 15, 0, 0);
  return dateToTime(d);
}

/**
 * An optional time of day ("HH:mm", or "" when not set).
 */
export function TimeField({
  label,
  value,
  onChange,
  disabled,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  if (!value) {
    return (
      <Pressable
        disabled={disabled}
        onPress={() => onChange(nowRoundedTime())}
        style={[styles.field, styles.inlineField]}
      >
        <Text style={[styles.label, { marginBottom: 0 }]}>{label}</Text>
        <Text style={{ color: colors.primary, fontWeight: "600" }}>Add</Text>
      </Pressable>
    );
  }
  return (
    <View style={[styles.field, styles.inlineField]}>
      <Text style={[styles.label, { marginBottom: 0, flex: 1 }]}>{label}</Text>
      {Platform.OS === "ios" ? (
        <DateTimePicker
          value={timeToDate(value)}
          mode="time"
          display="compact"
          minuteInterval={5}
          themeVariant={colorScheme}
          disabled={disabled}
          onChange={(_, d) => d && onChange(dateToTime(d))}
        />
      ) : (
        <Pressable disabled={disabled} onPress={() => setOpen(true)}>
          <Text style={{ color: colors.text, fontWeight: "600" }}>
            {formatTime(value)}
          </Text>
        </Pressable>
      )}
      {!disabled ? (
        <Pressable
          onPress={() => onChange("")}
          hitSlop={10}
          style={{ marginLeft: space.sm }}
          accessibilityLabel={`Clear ${label}`}
        >
          <Ionicons name="close-circle" size={20} color={colors.faint} />
        </Pressable>
      ) : null}
      {open ? (
        <DateTimePicker
          value={timeToDate(value)}
          mode="time"
          onChange={(_, d) => {
            setOpen(false);
            if (d) onChange(dateToTime(d));
          }}
        />
      ) : null}
    </View>
  );
}

export function ToggleRow({
  label,
  hint,
  value,
  onChange,
}: {
  label: string;
  hint?: string;
  value: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <View style={[styles.field, styles.inlineField]}>
      <View style={{ flex: 1, paddingRight: space.md }}>
        <Text style={[styles.label, { marginBottom: 0 }]}>{label}</Text>
        {hint ? <Text style={styles.hint}>{hint}</Text> : null}
      </View>
      <Switch
        value={value}
        onValueChange={onChange}
        trackColor={{ true: colors.primary, false: colors.border }}
      />
    </View>
  );
}

export function Segmented<T extends string>({
  options,
  value,
  onChange,
}: {
  options: Array<{ value: T; label: string }>;
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <View style={styles.segmented}>
      {options.map((o) => {
        const active = o.value === value;
        return (
          <Pressable
            key={o.value}
            onPress={() => onChange(o.value)}
            style={[styles.segment, active && styles.segmentActive]}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
          >
            <Text
              style={[styles.segmentText, active && styles.segmentTextActive]}
            >
              {o.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** A tappable list row. */
export function Row({
  title,
  subtitle,
  right,
  rightSub,
  icon,
  iconColor = colors.primary,
  onPress,
  badge,
}: {
  title: string;
  subtitle?: string | null;
  right?: string | null;
  rightSub?: string | null;
  icon?: IconName | string;
  iconColor?: string;
  onPress?: () => void;
  badge?: React.ReactNode;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      style={({ pressed }) => [
        styles.row,
        pressed && onPress ? { opacity: 0.7 } : null,
      ]}
    >
      {icon ? (
        <View style={[styles.rowIcon, { backgroundColor: `${iconColor}18` }]}>
          <Icon name={icon} size={20} color={iconColor} />
        </View>
      ) : null}
      <View style={{ flex: 1 }}>
        <Text style={styles.rowTitle} numberOfLines={1}>
          {title}
        </Text>
        {subtitle ? (
          <Text style={styles.rowSubtitle} numberOfLines={2}>
            {subtitle}
          </Text>
        ) : null}
        {badge ? (
          <View style={{ marginTop: 6, flexDirection: "row" }}>{badge}</View>
        ) : null}
      </View>
      {right || rightSub ? (
        <View style={{ alignItems: "flex-end", marginLeft: space.sm }}>
          {right ? <Text style={styles.rowRight}>{right}</Text> : null}
          {rightSub ? <Text style={styles.rowSubtitle}>{rightSub}</Text> : null}
        </View>
      ) : null}
      {onPress ? (
        <Icon name="chevron-forward" size={16} color={colors.faint} />
      ) : null}
    </Pressable>
  );
}

export function Divider() {
  return <View style={styles.divider} />;
}

export function Pill({
  label,
  tone = "neutral",
  icon,
}: {
  label: string;
  tone?: "neutral" | "success" | "warning" | "danger" | "primary";
  icon?: IconName;
}) {
  const palette = {
    neutral: { bg: colors.neutralSoft, fg: colors.muted },
    success: { bg: colors.successSoft, fg: colors.success },
    warning: { bg: colors.warningSoft, fg: colors.warning },
    danger: { bg: colors.dangerSoft, fg: colors.danger },
    primary: { bg: colors.primarySoft, fg: colors.primary },
  }[tone];
  return (
    <View style={[styles.pill, { backgroundColor: palette.bg }]}>
      {icon ? <Icon name={icon} size={12} color={palette.fg} /> : null}
      <Text style={[styles.pillText, { color: palette.fg }]}>{label}</Text>
    </View>
  );
}

export function SyncPill({ status }: { status: SyncStatus }) {
  switch (status) {
    case "synced":
      return (
        <Pill label="In ProBooks" tone="success" icon="cloud-done-outline" />
      );
    case "needs_info":
      return (
        <Pill
          label="Needs details"
          tone="warning"
          icon="alert-circle-outline"
        />
      );
    case "error":
      return <Pill label="Not sent" tone="danger" icon="warning-outline" />;
    case "deleting":
      return <Pill label="Deleting" tone="neutral" icon="trash-outline" />;
    default:
      return (
        <Pill label="On phone" tone="neutral" icon="phone-portrait-outline" />
      );
  }
}

export function EmptyState({
  icon,
  title,
  body,
  action,
}: {
  icon: IconName;
  title: string;
  body?: string;
  action?: React.ReactNode;
}) {
  return (
    <View style={styles.empty}>
      <View style={styles.emptyIcon}>
        <Icon name={icon} size={30} color={colors.primary} />
      </View>
      <Text style={styles.emptyTitle}>{title}</Text>
      {body ? <Text style={styles.emptyBody}>{body}</Text> : null}
      {action ? (
        <View style={{ marginTop: space.lg, alignSelf: "stretch" }}>
          {action}
        </View>
      ) : null}
    </View>
  );
}

export function Banner({
  tone = "warning",
  text,
  action,
  onPress,
}: {
  tone?: "warning" | "danger" | "primary";
  text: string;
  action?: string;
  onPress?: () => void;
}) {
  const palette = {
    warning: {
      bg: colors.warningSoft,
      fg: colors.warning,
      icon: "alert-circle",
    },
    danger: { bg: colors.dangerSoft, fg: colors.danger, icon: "warning" },
    primary: {
      bg: colors.primarySoft,
      fg: colors.primary,
      icon: "information-circle",
    },
  }[tone];
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      style={[styles.banner, { backgroundColor: palette.bg }]}
    >
      <Icon name={palette.icon} size={18} color={palette.fg} />
      <Text style={[styles.bannerText, { color: palette.fg }]}>{text}</Text>
      {action ? (
        <Text style={[styles.bannerAction, { color: palette.fg }]}>
          {action}
        </Text>
      ) : null}
    </Pressable>
  );
}

export interface PickOption {
  value: string;
  label: string;
  sublabel?: string | null;
}

/** A full-screen list to pick from, with search for long lists. */
export function PickerModal({
  visible,
  title,
  options,
  selected,
  onPick,
  onClose,
  footer,
}: {
  visible: boolean;
  title: string;
  options: PickOption[];
  selected?: string | null;
  onPick: (value: string) => void;
  onClose: () => void;
  footer?: React.ReactNode;
}) {
  const [query, setQuery] = useState("");
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter(
      (o) =>
        o.label.toLowerCase().includes(q) ||
        (o.sublabel || "").toLowerCase().includes(q),
    );
  }, [options, query]);

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      <View style={{ flex: 1, backgroundColor: colors.background }}>
        <View style={styles.modalHeader}>
          <Text style={styles.modalTitle}>{title}</Text>
          <Pressable onPress={onClose} hitSlop={12}>
            <Text style={styles.modalClose}>Done</Text>
          </Pressable>
        </View>
        {options.length > 8 ? (
          <TextInput
            placeholder="Search"
            placeholderTextColor={colors.faint}
            value={query}
            onChangeText={setQuery}
            style={[
              styles.input,
              { marginHorizontal: space.lg, marginBottom: space.sm },
            ]}
            clearButtonMode="while-editing"
          />
        ) : null}
        <FlatList
          data={filtered}
          keyExtractor={(o) => o.value}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{
            paddingHorizontal: space.lg,
            paddingBottom: 40,
          }}
          ItemSeparatorComponent={Divider}
          ListFooterComponent={
            footer ? (
              <View style={{ marginTop: space.lg }}>{footer}</View>
            ) : undefined
          }
          ListEmptyComponent={
            <Text style={[styles.hint, { textAlign: "center", marginTop: 30 }]}>
              Nothing here yet.
            </Text>
          }
          renderItem={({ item }) => (
            <Pressable
              onPress={() => {
                onPick(item.value);
                setQuery("");
                onClose();
              }}
              style={({ pressed }) => [
                styles.pickRow,
                pressed ? { opacity: 0.6 } : null,
              ]}
            >
              <View style={{ flex: 1 }}>
                <Text style={styles.rowTitle}>{item.label}</Text>
                {item.sublabel ? (
                  <Text style={styles.rowSubtitle}>{item.sublabel}</Text>
                ) : null}
              </View>
              {item.value === selected ? (
                <Icon name="checkmark" size={20} color={colors.primary} />
              ) : null}
            </Pressable>
          )}
        />
      </View>
    </Modal>
  );
}

function makeStyles() {
  return StyleSheet.create({
    screen: { flex: 1, backgroundColor: colors.background },
    content: { padding: space.lg, paddingBottom: 48 },
    header: {
      flexDirection: "row",
      alignItems: "flex-end",
      marginBottom: space.lg,
      marginTop: space.sm,
    },
    subtitleRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 4,
      marginBottom: 2,
    },
    subtitle: { color: colors.primary, fontSize: 15, fontWeight: "600" },
    title: {
      fontSize: 32,
      fontWeight: "800",
      color: colors.text,
      letterSpacing: -0.5,
    },
    card: {
      backgroundColor: colors.card,
      borderRadius: radius.lg,
      padding: space.lg,
      marginBottom: space.md,
      shadowColor: colors.shadow,
      shadowOpacity: 0.05,
      shadowRadius: 12,
      shadowOffset: { width: 0, height: 4 },
      elevation: 1,
    },
    sectionRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      marginTop: space.md,
      marginBottom: space.sm,
    },
    sectionTitle: {
      fontSize: 13,
      fontWeight: "700",
      color: colors.muted,
      textTransform: "uppercase",
      letterSpacing: 0.6,
    },
    button: {
      minHeight: 52,
      borderRadius: radius.md,
      paddingHorizontal: space.lg,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: space.sm,
    },
    buttonText: { fontSize: 17, fontWeight: "700" },
    field: { marginBottom: space.lg },
    inlineField: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
    },
    label: {
      fontSize: 14,
      fontWeight: "600",
      color: colors.muted,
      marginBottom: 6,
    },
    hint: { fontSize: 13, color: colors.muted, marginTop: 4 },
    input: {
      backgroundColor: colors.card,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.md,
      paddingHorizontal: space.md,
      paddingVertical: 13,
      fontSize: 17,
      color: colors.text,
    },
    selectInput: { flexDirection: "row", alignItems: "center" },
    segmented: {
      flexDirection: "row",
      backgroundColor: colors.segment,
      borderRadius: radius.md,
      padding: 3,
      marginBottom: space.lg,
    },
    segment: {
      flex: 1,
      paddingVertical: 10,
      borderRadius: 11,
      alignItems: "center",
    },
    segmentActive: {
      backgroundColor: colors.card,
      shadowColor: colors.shadow,
      shadowOpacity: 0.08,
      shadowRadius: 4,
      shadowOffset: { width: 0, height: 1 },
    },
    segmentText: { fontSize: 15, fontWeight: "600", color: colors.muted },
    segmentTextActive: { color: colors.text },
    row: {
      flexDirection: "row",
      alignItems: "center",
      paddingVertical: space.md,
      gap: space.md,
    },
    rowIcon: {
      width: 38,
      height: 38,
      borderRadius: 12,
      alignItems: "center",
      justifyContent: "center",
    },
    rowTitle: { fontSize: 16, fontWeight: "600", color: colors.text },
    rowSubtitle: { fontSize: 13, color: colors.muted, marginTop: 2 },
    rowRight: { fontSize: 16, fontWeight: "700", color: colors.text },
    divider: {
      height: StyleSheet.hairlineWidth,
      backgroundColor: colors.border,
    },
    pill: {
      flexDirection: "row",
      alignItems: "center",
      gap: 4,
      paddingHorizontal: 8,
      paddingVertical: 3,
      borderRadius: radius.pill,
      alignSelf: "flex-start",
    },
    pillText: { fontSize: 12, fontWeight: "700" },
    empty: {
      alignItems: "center",
      paddingVertical: 40,
      paddingHorizontal: space.lg,
    },
    emptyIcon: {
      width: 64,
      height: 64,
      borderRadius: 20,
      backgroundColor: colors.primarySoft,
      alignItems: "center",
      justifyContent: "center",
      marginBottom: space.md,
    },
    emptyTitle: {
      fontSize: 18,
      fontWeight: "700",
      color: colors.text,
      textAlign: "center",
    },
    emptyBody: {
      fontSize: 15,
      color: colors.muted,
      textAlign: "center",
      marginTop: 6,
      lineHeight: 21,
    },
    banner: {
      flexDirection: "row",
      alignItems: "center",
      gap: space.sm,
      padding: space.md,
      borderRadius: radius.md,
      marginBottom: space.md,
    },
    bannerText: { flex: 1, fontSize: 14, fontWeight: "600" },
    bannerAction: { fontSize: 14, fontWeight: "800" },
    modalHeader: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      padding: space.lg,
    },
    modalTitle: { fontSize: 20, fontWeight: "800", color: colors.text },
    modalClose: { fontSize: 17, fontWeight: "600", color: colors.primary },
    pickRow: {
      flexDirection: "row",
      alignItems: "center",
      paddingVertical: 14,
    },
  });
}

/** Shared styles; rebuilt in place when the color scheme changes. */
export const styles = makeStyles();

export function refreshStyles() {
  Object.assign(styles, makeStyles());
}
