import React from "react";
import { ActivityIndicator, View } from "react-native";
import { Stack } from "expo-router/stack";
import { StatusBar } from "expo-status-bar";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { AppProvider, useApp } from "../lib/AppState";
import { colors } from "../components/theme";

function Navigator() {
  const { ready } = useApp();
  if (!ready) {
    return (
      <View
        style={{
          flex: 1,
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: colors.background,
        }}
      >
        <ActivityIndicator color={colors.primary} />
      </View>
    );
  }
  const modal = { presentation: "modal" as const, headerShown: true };
  return (
    <Stack
      screenOptions={{
        headerTintColor: colors.primary,
        headerTitleStyle: { color: colors.text, fontWeight: "700" },
        contentStyle: { backgroundColor: colors.background },
        headerShadowVisible: false,
        headerStyle: { backgroundColor: colors.background },
      }}
    >
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      <Stack.Screen name="hours-edit" options={{ ...modal, title: "Hours" }} />
      <Stack.Screen
        name="receipt-new"
        options={{ ...modal, title: "Snap a receipt" }}
      />
      <Stack.Screen name="receipt/[id]" options={{ title: "Receipt" }} />
      <Stack.Screen name="job/[id]" options={{ title: "Job" }} />
      <Stack.Screen name="job-edit" options={{ ...modal, title: "Job" }} />
      <Stack.Screen name="invoice/[id]" options={{ title: "Invoice" }} />
      <Stack.Screen
        name="bill-job"
        options={{ ...modal, title: "Bill this job" }}
      />
      <Stack.Screen name="signin" options={{ ...modal, title: "Sign in" }} />
    </Stack>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <AppProvider>
        <StatusBar style="dark" />
        <Navigator />
      </AppProvider>
    </SafeAreaProvider>
  );
}
