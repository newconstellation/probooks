import React from "react";
import { ActivityIndicator, View, useColorScheme } from "react-native";
import { Stack } from "expo-router/stack";
import { StatusBar } from "expo-status-bar";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { AppProvider, useApp } from "../lib/AppState";
import {
  applyColorScheme,
  colorScheme,
  colors,
  resolveColorScheme,
} from "../components/theme";
import { refreshStyles } from "../components/ui";

/**
 * Applies the light or dark palette before anything renders, and remounts
 * the screens when it changes so every style picks up the new colors.
 */
function Themed() {
  const { themeSetting } = useApp();
  const system = useColorScheme();
  const scheme = resolveColorScheme(themeSetting, system);
  if (scheme !== colorScheme) {
    applyColorScheme(scheme);
    refreshStyles();
  }
  return (
    <React.Fragment key={scheme}>
      <StatusBar style={scheme === "dark" ? "light" : "dark"} />
      <Navigator />
    </React.Fragment>
  );
}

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
        name="invoice-edit"
        options={{ ...modal, title: "Edit invoice" }}
      />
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
        <Themed />
      </AppProvider>
    </SafeAreaProvider>
  );
}
