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
  Segmented,
  ToggleRow,
  styles,
} from "../../components/ui";
import { useApp, useLoad } from "../../lib/AppState";
import * as db from "../../lib/db";
import { formatAgo } from "../../lib/dates";
import { sessionDaysLeft } from "../../lib/session";
import { LOCAL_BUSINESS_ID } from "../../lib/types";
import type { InvoiceNumbering } from "../../lib/api";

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
    doubleTimeAfter,
    setDoubleTimeAfter,
    themeSetting,
    setThemeSetting,
    changed,
  } = useApp();
  const [scanBlackAndWhite, setScanBlackAndWhite] = React.useState(true);
  React.useEffect(() => {
    db.getSetting("scanColor").then((v) => setScanBlackAndWhite(v !== "1"));
  }, []);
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

      <SectionTitle>Overtime</SectionTitle>
      <Card>
        <View style={{ flexDirection: "row", gap: 12 }}>
          <Field
            style={{ flex: 1, marginBottom: 0 }}
            label="Overtime starts after"
            defaultValue={String(overtimeAfter)}
            keyboardType="decimal-pad"
            onEndEditing={(e) => {
              const value = Number(e.nativeEvent.text);
              if (value > 0 && value <= 24) setOvertimeAfter(value);
            }}
            hint="Hours in a day (1.5x)"
          />
          <Field
            style={{ flex: 1, marginBottom: 0 }}
            label="Double time starts after"
            defaultValue={doubleTimeAfter ? String(doubleTimeAfter) : ""}
            placeholder="Off"
            keyboardType="decimal-pad"
            onEndEditing={(e) => {
              const text = e.nativeEvent.text.trim();
              const value = Number(text);
              if (!text || value === 0) setDoubleTimeAfter(0);
              else if (value > 0 && value <= 24) setDoubleTimeAfter(value);
            }}
            hint="Hours in a day (2x)"
          />
        </View>
        <Text style={[styles.hint, { marginTop: 8 }]}>
          Used to split the hours when you stop the timer or enter start and end
          times, on jobs that bill overtime. You can change the split before
          saving.
        </Text>
      </Card>

      {session && business.id !== LOCAL_BUSINESS_ID ? (
        <InvoiceNumberingCard />
      ) : null}

      <SectionTitle>Receipts</SectionTitle>
      <Card>
        <ToggleRow
          label="Scan in black and white"
          hint="Crisp, high-contrast scans that are easy to read. Turn off to keep color."
          value={scanBlackAndWhite}
          onChange={async (v) => {
            setScanBlackAndWhite(v);
            await db.setSetting("scanColor", v ? "0" : "1");
          }}
        />
      </Card>

      <SectionTitle>Appearance</SectionTitle>
      <Segmented
        value={themeSetting}
        onChange={setThemeSetting}
        options={[
          { value: "system", label: "Automatic" },
          { value: "light", label: "Light" },
          { value: "dark", label: "Dark" },
        ]}
      />

      <Text style={[styles.hint, { textAlign: "center", marginTop: 16 }]}>
        ProBooks mobile {Constants.expoConfig?.version || ""}
      </Text>
    </Screen>
  );
}

/** Invoice numbers for the current business: prefix and next number. */
function InvoiceNumberingCard() {
  const { api, business, online } = useApp();
  const [numbering, setNumbering] = React.useState<InvoiceNumbering | null>(
    null,
  );
  const [status, setStatus] = React.useState<string | null>(null);

  React.useEffect(() => {
    setNumbering(null);
    const client = api();
    if (!client || !online) return;
    client
      .forBusiness(business.id)
      .invoiceNumbering()
      .then(setNumbering)
      .catch(() => setStatus("Couldn't load the invoice numbers."));
  }, [api, business.id, online]);

  const save = async (next: InvoiceNumbering) => {
    setNumbering(next);
    const client = api();
    if (!client) return;
    try {
      // Job invoices need automatic numbers, so it stays on.
      await client
        .forBusiness(business.id)
        .saveInvoiceNumbering({ ...next, autoIncrement: true });
      setStatus("Saved.");
    } catch (err) {
      setStatus(err instanceof Error ? err.message : "Not saved.");
    }
  };

  const preview = numbering ? `${numbering.prefix}${numbering.nextNumber}` : "";

  return (
    <>
      <SectionTitle>Invoice numbers</SectionTitle>
      <Card>
        {!numbering ? (
          <Text style={styles.hint}>
            {online
              ? status || "Loading..."
              : "Connect to the internet to change invoice numbers."}
          </Text>
        ) : (
          <>
            <View style={{ flexDirection: "row", gap: 12 }}>
              <Field
                style={{ flex: 1 }}
                label="Prefix"
                defaultValue={numbering.prefix}
                autoCapitalize="characters"
                autoCorrect={false}
                placeholder="INV-"
                onEndEditing={(e) =>
                  save({ ...numbering, prefix: e.nativeEvent.text })
                }
              />
              <Field
                style={{ flex: 1 }}
                label="Next number"
                defaultValue={numbering.nextNumber}
                keyboardType="number-pad"
                placeholder="00001"
                onEndEditing={(e) => {
                  const text = e.nativeEvent.text.trim();
                  if (/^\d+$/.test(text))
                    save({ ...numbering, nextNumber: text });
                  else setStatus("The next number needs digits only.");
                }}
              />
            </View>
            <Text style={styles.hint}>
              {`The next invoice will be ${preview}. Each business has its own numbers. To change one invoice's number, open the invoice and tap Edit.`}
              {status ? ` ${status}` : ""}
            </Text>
          </>
        )}
      </Card>
    </>
  );
}
