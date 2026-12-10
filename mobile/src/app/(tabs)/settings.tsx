import React from "react";
import { Alert, Text, View } from "react-native";
import { router } from "expo-router";
import Constants from "expo-constants";
import { SyncBadge } from "../../components/AppChrome";
import {
  Banner,
  Button,
  Card,
  Divider,
  Field,
  Row,
  Screen,
  SectionTitle,
  styles,
} from "../../components/ui";
import { useApp, useLoad } from "../../lib/AppState";
import * as db from "../../lib/db";
import { formatAgo } from "../../lib/dates";
import { sessionDaysLeft } from "../../lib/session";
import { LOCAL_BUSINESS_ID } from "../../lib/types";

export default function SettingsScreen() {
  const {
    session,
    sessionExpired,
    businesses,
    business,
    setBusinessId,
    signOut,
    syncNow,
    syncing,
    unsent,
    overtimeAfter,
    setOvertimeAfter,
    changed,
  } = useApp();
  const localCount = useLoad(() => db.countRecords(LOCAL_BUSINESS_ID), []);

  const moveLocal = () => {
    if (business.id === LOCAL_BUSINESS_ID) return;
    Alert.alert(
      `Move to ${business.name}?`,
      `${localCount} item${localCount === 1 ? "" : "s"} saved before you signed in will be sent to ${business.name}.`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Move",
          onPress: async () => {
            await db.moveLocalRecords(LOCAL_BUSINESS_ID, business.id);
            changed();
          },
        },
      ],
    );
  };

  const confirmSignOut = () =>
    Alert.alert(
      "Sign out?",
      unsent > 0
        ? `${unsent} item${unsent === 1 ? " is" : "s are"} not sent yet. They stay on this phone and send after you sign in again.`
        : "Your saved data stays on this phone.",
      [
        { text: "Cancel", style: "cancel" },
        { text: "Sign out", style: "destructive", onPress: signOut },
      ],
    );

  return (
    <Screen title="Settings" right={<SyncBadge />}>
      <SectionTitle>ProBooks account</SectionTitle>
      <Card style={{ paddingVertical: 4 }}>
        {session ? (
          <>
            <Row
              icon="person-circle-outline"
              title={session.email}
              subtitle={
                sessionExpired
                  ? "Sign-in expired"
                  : `${session.serverUrl.replace(/^https?:\/\//, "")} · ${sessionDaysLeft(session)} days until you sign in again`
              }
            />
            <Divider />
            {sessionExpired ? (
              <Row
                icon="log-in-outline"
                title="Sign in again"
                onPress={() => router.push("/signin")}
              />
            ) : null}
            <Row
              icon="log-out-outline"
              title="Sign out"
              onPress={confirmSignOut}
            />
          </>
        ) : (
          <Row
            icon="log-in-outline"
            title="Sign in to ProBooks"
            subtitle="Until then, everything saves on this phone only."
            onPress={() => router.push("/signin")}
          />
        )}
      </Card>

      {businesses.length > 0 ? (
        <>
          <SectionTitle>Business</SectionTitle>
          <Card style={{ paddingVertical: 4 }}>
            {businesses.map((b, i) => (
              <View key={b.id}>
                {i > 0 ? <Divider /> : null}
                <Row
                  icon={
                    b.id === business.id
                      ? "checkmark-circle"
                      : "ellipse-outline"
                  }
                  title={b.name}
                  subtitle={`Last synced ${formatAgo(b.syncedAt)}`}
                  onPress={() => setBusinessId(b.id)}
                />
              </View>
            ))}
          </Card>
        </>
      ) : null}

      {localCount && businesses.length > 0 ? (
        <Banner
          tone="primary"
          text={`${localCount} item${localCount === 1 ? "" : "s"} saved before you signed in.`}
          action={
            business.id === LOCAL_BUSINESS_ID
              ? undefined
              : `Move to ${business.name}`
          }
          onPress={business.id === LOCAL_BUSINESS_ID ? undefined : moveLocal}
        />
      ) : null}

      <SectionTitle>Sync</SectionTitle>
      <Card>
        <Text style={styles.rowSubtitle}>
          {unsent > 0
            ? `${unsent} item${unsent === 1 ? "" : "s"} waiting to send.`
            : "Everything is sent."}{" "}
          It sends by itself when you're online and signed in.
        </Text>
        <Button
          title="Sync now"
          icon="sync"
          kind="secondary"
          onPress={syncNow}
          loading={syncing}
          disabled={!session}
          style={{ marginTop: 12 }}
        />
      </Card>

      <SectionTitle>Timer</SectionTitle>
      <Card>
        <Field
          label="Overtime starts after (hours in a day)"
          defaultValue={String(overtimeAfter)}
          keyboardType="decimal-pad"
          onEndEditing={(e) => {
            const value = Number(e.nativeEvent.text);
            if (value > 0 && value <= 24) setOvertimeAfter(value);
          }}
          hint="Used when you stop the timer on a job that bills overtime. You can change the split before saving."
          style={{ marginBottom: 0 }}
        />
      </Card>

      <Text style={[styles.hint, { textAlign: "center", marginTop: 16 }]}>
        ProBooks mobile {Constants.expoConfig?.version || ""}
      </Text>
    </Screen>
  );
}
