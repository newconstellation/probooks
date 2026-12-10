import React, { useState } from "react";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import { router } from "expo-router";
import { useApp } from "../lib/AppState";
import { LOCAL_BUSINESS_ID } from "../lib/types";
import { colors } from "./theme";
import { Banner, Icon, PickerModal } from "./ui";

/** Top-right badge: what is waiting to send, and a tap to send it now. */
export function SyncBadge() {
  const { session, online, syncing, unsent, syncNow } = useApp();
  const icon = !session
    ? "cloud-offline-outline"
    : !online
      ? "cloud-offline-outline"
      : unsent > 0
        ? "cloud-upload-outline"
        : "cloud-done-outline";
  return (
    <Pressable
      onPress={() => (session ? syncNow() : router.push("/signin"))}
      hitSlop={10}
      accessibilityRole="button"
      accessibilityLabel={
        unsent > 0 ? `${unsent} items waiting to send` : "Sync"
      }
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 6,
        backgroundColor: colors.card,
        paddingHorizontal: 12,
        paddingVertical: 8,
        borderRadius: 999,
        borderWidth: 1,
        borderColor: colors.border,
      }}
    >
      {syncing ? (
        <ActivityIndicator size="small" color={colors.primary} />
      ) : (
        <Icon
          name={icon}
          size={18}
          color={unsent > 0 ? colors.warning : colors.primary}
        />
      )}
      {unsent > 0 ? (
        <Text style={{ fontWeight: "700", color: colors.warning }}>
          {unsent}
        </Text>
      ) : null}
    </Pressable>
  );
}

/** Lets the page title's business line switch businesses. */
export function useBusinessSwitcher() {
  const { businesses, business, setBusinessId } = useApp();
  const [open, setOpen] = useState(false);
  const canSwitch = businesses.length > 1;
  const modal = (
    <PickerModal
      visible={open}
      title="Business"
      options={businesses.map((b) => ({ value: b.id, label: b.name }))}
      selected={business.id}
      onPick={(id) => setBusinessId(id)}
      onClose={() => setOpen(false)}
    />
  );
  return {
    subtitle: business.name,
    onSubtitlePress: canSwitch ? () => setOpen(true) : undefined,
    modal,
  };
}

/** Status notes shown at the top of the main tabs. */
export function StatusBanners() {
  const { session, sessionExpired, online, syncError, business } = useApp();
  if (!session) {
    return (
      <Banner
        tone="primary"
        text="Saving on this phone only. Sign in to send it to ProBooks."
        action="Sign in"
        onPress={() => router.push("/signin")}
      />
    );
  }
  if (sessionExpired) {
    return (
      <Banner
        tone="warning"
        text="Your sign-in expired. Everything is still saved on this phone."
        action="Sign in"
        onPress={() => router.push("/signin")}
      />
    );
  }
  if (business.id === LOCAL_BUSINESS_ID) {
    return (
      <Banner
        tone="primary"
        text="Pick a business to send this phone's records to."
        action="Settings"
        onPress={() => router.push("/settings")}
      />
    );
  }
  if (!online) {
    return (
      <View>
        <Banner
          tone="primary"
          text="Offline. You can keep working; it sends when you're back online."
        />
      </View>
    );
  }
  if (syncError) return <Banner tone="warning" text={syncError} />;
  return null;
}
