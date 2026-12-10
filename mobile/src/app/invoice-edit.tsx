import React, { useEffect, useState } from "react";
import { Text } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import {
  Banner,
  Button,
  DateField,
  Field,
  Screen,
  styles,
} from "../components/ui";
import { useApp } from "../lib/AppState";
import * as db from "../lib/db";
import { todayISO } from "../lib/dates";
import { invoiceFromServer } from "../lib/sync";

/**
 * Changes an invoice's number and dates. The lines follow the hours and
 * receipts on it: change those to change the lines.
 */
export default function InvoiceEditScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { business, api, online, refresh } = useApp();
  const [invoiceNo, setInvoiceNo] = useState("");
  const [invoiceDate, setInvoiceDate] = useState(todayISO());
  const [dueDate, setDueDate] = useState(todayISO());
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    db.getInvoice(business.id, Number(id)).then((inv) => {
      if (!inv) return;
      setInvoiceNo(inv.invoiceNo || "");
      if (inv.invoiceDate) setInvoiceDate(inv.invoiceDate.slice(0, 10));
      if (inv.dueDate) setDueDate(inv.dueDate.slice(0, 10));
    });
  }, [business.id, id]);

  const save = async () => {
    const client = api();
    if (!client || !online)
      return setError("Connect to the internet to change an invoice.");
    if (!invoiceNo.trim()) return setError("Enter the invoice number.");
    if (dueDate < invoiceDate)
      return setError("The due date can't be before the invoice date.");
    setSaving(true);
    setError(null);
    try {
      const b = client.forBusiness(business.id);
      await b.editInvoiceDetails(Number(id), {
        invoiceNo: invoiceNo.trim(),
        invoiceDate,
        dueDate,
      });
      const fresh = invoiceFromServer(business.id, await b.invoice(Number(id)));
      await db.replaceInvoice(fresh);
      refresh();
      router.back();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "The invoice was not changed.",
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <Screen edges={["bottom"]}>
      {error ? <Banner tone="danger" text={error} /> : null}
      <Field
        label="Invoice number"
        value={invoiceNo}
        onChangeText={setInvoiceNo}
        autoCapitalize="characters"
        autoCorrect={false}
      />
      <DateField
        label="Invoice date"
        value={invoiceDate}
        onChange={setInvoiceDate}
      />
      <DateField label="Due date" value={dueDate} onChange={setDueDate} />
      <Text style={[styles.hint, { marginBottom: 16 }]}>
        The lines come from the hours and receipts on this invoice. Edit those
        and the invoice updates to match.
      </Text>
      <Button
        title={saving ? "Saving..." : "Update invoice"}
        icon="checkmark"
        onPress={save}
        disabled={saving}
      />
    </Screen>
  );
}
