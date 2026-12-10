import React, { useMemo, useState } from "react";
import { Text } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { colors } from "../components/theme";
import {
  Banner,
  Button,
  Card,
  PickerModal,
  Screen,
  Segmented,
  SelectField,
  styles,
} from "../components/ui";
import { useApp, useLoad } from "../lib/AppState";
import * as db from "../lib/db";
import { formatShortDate } from "../lib/dates";
import { formatQuantity } from "../lib/labor";
import { formatMoney } from "../lib/money";
import { summarizeJobs } from "../lib/summary";

/**
 * Bills everything unbilled on a job: on a new draft invoice, or added to an
 * open invoice of the client. Sent with the next sync.
 */
export default function BillJobScreen() {
  const { jobId } = useLocalSearchParams<{ jobId: string }>();
  const { business, changed, session } = useApp();
  const job = useLoad(() => db.getJob(jobId), [jobId]);
  const entries = useLoad(() => db.listJobTimeEntries(jobId), [jobId]);
  const receipts = useLoad(() => db.listJobReceipts(jobId), [jobId]);
  const invoices = useLoad(
    () =>
      job?.clientServerId
        ? db.listOpenInvoicesForClient(business.id, job.clientServerId)
        : Promise.resolve([]),
    [business.id, job?.clientServerId],
  );
  const [target, setTarget] = useState<"new" | "open">("new");
  const [invoiceId, setInvoiceId] = useState("");
  const [picking, setPicking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const summary = useMemo(() => {
    if (!job) return null;
    return summarizeJobs(
      [{ ...job, overtimeBillable: !!job.overtimeBillable }],
      (entries || []).filter((e) => !e.invoiceServerId),
      (receipts || []).filter((r) => r.reimbursable && !r.invoiceServerId),
    ).get(job.id);
  }, [job, entries, receipts]);
  const invoice = invoices?.find((i) => String(i.serverId) === invoiceId);

  const save = async () => {
    if (!job) return;
    if (target === "open" && !invoiceId) return setError("Pick the invoice.");
    await db.createBillRequest(
      business.id,
      job.id,
      target === "open" ? Number(invoiceId) : null,
    );
    changed();
    router.back();
  };

  return (
    <Screen edges={["bottom"]}>
      {!session ? (
        <Banner
          tone="primary"
          text="This waits on the phone until you sign in to ProBooks."
        />
      ) : null}
      {error ? <Banner tone="danger" text={error} /> : null}
      <Card>
        <Text style={styles.sectionTitle}>Unbilled on {job?.name}</Text>
        <Text
          style={{
            fontSize: 30,
            fontWeight: "800",
            color: colors.text,
            marginTop: 6,
          }}
        >
          {formatMoney(summary?.total || 0, business.currency)}
        </Text>
        <Text style={styles.rowSubtitle}>
          {formatQuantity(summary?.hours || 0)} hrs,{" "}
          {formatQuantity(summary?.overtime || 0)} overtime,{" "}
          {formatQuantity(summary?.days || 0)} days, and{" "}
          {formatMoney(summary?.expensesAmount || 0, business.currency)} of
          receipts to bill back.
        </Text>
      </Card>
      <Segmented
        value={target}
        onChange={setTarget}
        options={[
          { value: "new", label: "New invoice" },
          { value: "open", label: "Add to open invoice" },
        ]}
      />
      {target === "new" ? (
        <Text style={[styles.hint, { marginTop: -6, marginBottom: 16 }]}>
          ProBooks makes a draft invoice for {job?.clientName} with the labor
          and receipts, with the receipt photos attached. Review and send it
          from ProBooks.
        </Text>
      ) : (
        <SelectField
          label="Invoice"
          value={
            invoice
              ? `${invoice.invoiceNo} · ${formatShortDate(invoice.invoiceDate)} · ${formatMoney(invoice.total, business.currency)}`
              : null
          }
          placeholder={
            invoices && invoices.length === 0
              ? "No open invoices for this client"
              : "Pick an invoice"
          }
          onPress={() => setPicking(true)}
        />
      )}
      <Button
        title="Bill this job"
        icon="document-text-outline"
        onPress={save}
      />
      <PickerModal
        visible={picking}
        title="Open invoices"
        options={(invoices || []).map((i) => ({
          value: String(i.serverId),
          label: `${i.invoiceNo || "Invoice"} · ${formatMoney(i.total, business.currency)}`,
          sublabel: formatShortDate(i.invoiceDate),
        }))}
        selected={invoiceId}
        onPick={setInvoiceId}
        onClose={() => setPicking(false)}
      />
    </Screen>
  );
}
