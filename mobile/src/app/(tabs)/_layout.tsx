import React from "react";
import { Tabs } from "expo-router/js-tabs";
import { colors } from "../../components/theme";
import { Icon } from "../../components/ui";

const tabIcon =
  (name: string) =>
  ({ color, size }: { color: unknown; size: number }) => (
    <Icon name={name} color={String(color)} size={size} />
  );

export default function TabsLayout() {
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.faint,
        tabBarStyle: {
          backgroundColor: colors.card,
          borderTopColor: colors.border,
        },
        tabBarLabelStyle: { fontSize: 11, fontWeight: "600" },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{ title: "Hours", tabBarIcon: tabIcon("time-outline") }}
      />
      <Tabs.Screen
        name="receipts"
        options={{ title: "Receipts", tabBarIcon: tabIcon("receipt-outline") }}
      />
      <Tabs.Screen
        name="jobs"
        options={{ title: "Jobs", tabBarIcon: tabIcon("briefcase-outline") }}
      />
      <Tabs.Screen
        name="invoices"
        options={{
          title: "Invoices",
          tabBarIcon: tabIcon("document-text-outline"),
        }}
      />
      <Tabs.Screen
        name="settings"
        options={{ title: "Settings", tabBarIcon: tabIcon("settings-outline") }}
      />
    </Tabs>
  );
}
