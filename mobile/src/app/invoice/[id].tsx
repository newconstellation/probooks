import React, { useEffect, useState } from "react";
import { Alert, Linking, Text, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { Stack } from "expo-router/stack";
import { InvoiceStatus } from "../../components/InvoiceStatus";
import { colors } from "../../components/theme";
import {
  Banner,
  Button,
  Card,
  Divider,
  Row,
  Screen,
  SectionTitle,
  styles,
} from "../../components/ui";
import { useApp, useLoad } from "../../lib/AppState";
import * as db from "../../lib/db";
import { formatShortDate } from "../../lib/dates";
import { formatQuantity } from "../../lib/labor";
import { formatMoney } from "../../lib/money";
import { invoiceFromServer } from "../../lib/sync";
import type { InvoiceLine } from "../../lib/types";

export default function InvoiceScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { business, session, api, refresh, online, changed } = useApp();
  const [error, setError] = useState<string | null>(null);
  const invoice = useLoad(
    () => db.getInvoice(business.id, Number(id)),
    [business.id, id],
  );

  // Freshen the invoice when online; the saved copy shows meanwhile.
  useEffect(() => {
    const client = api();
    if (!client) return;
    client
      .forBusiness(business.id)
      .invoice(Number(id))
      .then(async (inv) => {
        const fresh = invoiceFromServer(business.id, inv);
        if (fresh.linesJson)
          await db.saveInvoiceLines(
            business.id,
            fresh.serverId,
            fresh.linesJson,
          );
        refresh();
      })
      .catch(() => undefined);
  }, [api, business.id, id, refresh]);

  if (!invoice) return <Screen edges={["bottom"]}>{null}</Screen>;
  const isDraft = !invoice.isDelivered;
  const hasPayments = invoice.dueAmount < invoice.total;
  const canEdit = !!session && !invoice.isWrittenOff;
  const canDelete = !!session && isDraft && !hasPayments;

  const remove = () =>
    Alert.alert(
      `Delete ${invoice.invoiceNo || "this invoice"}?`,
      "The hours and receipts on it go back to unbilled, so you can bill them again.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: async () => {
            const client = api();
            if (!client || !online) {
              setError("Connect to the internet to delete an invoice.");
              return;
            }
            try {
              await client
                .forBusiness(business.id)
                .deleteInvoice(invoice.serverId);
              await db.removeInvoice(business.id, invoice.serverId);
              changed();
              router.back();
            } catch (err) {
              setError(
                err instanceof Error
                  ? err.message
                  : "The invoice was not deleted.",
              );
            }
          },
        },
      ],
    );
  let lines: InvoiceLine[] = [];
  try {
    lines = invoice.linesJson ? JSON.parse(invoice.linesJson) : [];
  } catch {
    lines = [];
  }

  return (
    <Screen edges={["bottom"]}>
      <Stack.Screen options={{ title: invoice.invoiceNo || "Invoice" }} />
      {error ? <Banner tone="danger" text={error} /> : null}
      <Card>
        <View
          style={{
            flexDirection: "row",
            justifyContent: "space-between",
            alignItems: "center",
          }}
        >
          <Text style={[styles.rowTitle, { fontSize: 18 }]}>
            {invoice.clientName}
          </Text>
          <InvoiceStatus invoice={invoice} />
        </View>
        <Text
          style={{
            fontSize: 34,
            fontWeight: "800",
            color: colors.text,
            marginTop: 8,
          }}
        >
          {formatMoney(invoice.total, business.currency)}
        </Text>
        <Text style={styles.rowSubtitle}>
          Dated {formatShortDate(invoice.invoiceDate)} · due{" "}
          {formatShortDate(invoice.dueDate)}
        </Text>
        {invoice.dueAmount > 0 && !invoice.isFullyPaid ? (
          <Text
            style={[
              styles.rowSubtitle,
              { color: colors.warning, fontWeight: "700" },
            ]}
          >
            {formatMoney(invoice.dueAmount, business.currency)} still due
          </Text>
        ) : null}
      </Card>

      <SectionTitle>Lines</SectionTitle>
      <Card style={{ paddingVertical: 4 }}>
        {lines.length === 0 ? (
          <Text style={[styles.hint, { paddingVertical: 12 }]}>
            The lines show after the next sync.
          </Text>
        ) : null}
        {lines.map((line, i) => (
          <View key={i}>
            {i > 0 ? <Divider /> : null}
            <Row
              title={line.description || "Line"}
              subtitle={`${formatQuantity(line.quantity)} × ${formatMoney(line.rate, business.currency)}`}
              right={formatMoney(line.amount, business.currency)}
            />
          </View>
        ))}
      </Card>

      {canEdit ? (
        <Button
          title="Edit number and dates"
          icon="create-outline"
          kind="secondary"
          onPress={() =>
            router.push({
              pathname: "/invoice-edit",
              params: { id: String(invoice.serverId) },
            })
          }
          style={{ marginBottom: 12 }}
        />
      ) : null}
      {canDelete ? (
        <Button
          title="Delete draft invoice"
          kind="danger"
          onPress={remove}
          style={{ marginBottom: 12 }}
        />
      ) : null}
      {session ? (
        <Button
          title="Open ProBooks to send it"
          icon="open-outline"
          kind="secondary"
          onPress={() => Linking.openURL(`${session.serverUrl}/invoices`)}
        />
      ) : null}
    </Screen>
  );
}
