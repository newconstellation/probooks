import React, { useMemo } from "react";
import { Text, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { Stack } from "expo-router/stack";
import { colors } from "../../components/theme";
import {
  Banner,
  Button,
  Card,
  Divider,
  Row,
  Screen,
  SectionTitle,
  SyncPill,
  styles,
} from "../../components/ui";
import { useApp, useLoad } from "../../lib/AppState";
import * as db from "../../lib/db";
import { formatDay, formatShortDate } from "../../lib/dates";
import { billingLabel } from "../../lib/labels";
import {
  describeEntry,
  formatQuantity,
  getEntryAmount,
  getJobDoubleTimeRate,
  getJobOvertimeRate,
  jobRates,
} from "../../lib/labor";
import { formatMoney } from "../../lib/money";
import { getReceiptTagOption } from "../../lib/receiptTags";
import { describeSummary, summarizeJobs } from "../../lib/summary";

export default function JobScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { business, refresh } = useApp();
  const job = useLoad(() => db.getJob(id), [id]);
  const entries = useLoad(() => db.listJobTimeEntries(id), [id]);
  const receipts = useLoad(() => db.listJobReceipts(id), [id]);
  const invoices = useLoad(
    () =>
      job?.clientServerId
        ? db.listOpenInvoicesForClient(business.id, job.clientServerId)
        : Promise.resolve([]),
    [business.id, job?.clientServerId],
  );
  const billRequests = useLoad(
    () => db.listBillRequests(business.id),
    [business.id],
  );

  const rates = jobRates(job);
  const summary = useMemo(() => {
    if (!job) return null;
    return (
      summarizeJobs(
        [{ ...job, overtimeBillable: !!job.overtimeBillable }],
        (entries || []).filter((e) => !e.invoiceServerId),
        (receipts || []).filter((r) => r.reimbursable && !r.invoiceServerId),
      ).get(job.id) || null
    );
  }, [job, entries, receipts]);
  const pendingBill = (billRequests || []).find((b) => b.jobId === id);

  if (!job) return <Screen edges={["bottom"]}>{null}</Screen>;

  const rateParts = [
    job.hourlyRate
      ? `${formatMoney(job.hourlyRate, business.currency)}/hr`
      : null,
    job.dayRate ? `${formatMoney(job.dayRate, business.currency)}/day` : null,
    job.weekRate
      ? `${formatMoney(job.weekRate, business.currency)}/week`
      : null,
    job.perDiemRate
      ? `Per diem ${formatMoney(job.perDiemRate, business.currency)}`
      : null,
    job.overtimeBillable
      ? `OT ${formatMoney(getJobOvertimeRate(rates), business.currency)}/hr`
      : "No overtime",
    job.overtimeBillable
      ? `DT ${formatMoney(getJobDoubleTimeRate(rates), business.currency)}/hr`
      : null,
  ].filter(Boolean);

  return (
    <Screen edges={["bottom"]}>
      <Stack.Screen options={{ title: job.name }} />
      {job.error ? <Banner tone="danger" text={job.error} /> : null}
      {pendingBill ? (
        <Banner
          tone={pendingBill.syncStatus === "error" ? "danger" : "primary"}
          text={
            pendingBill.syncStatus === "error"
              ? `Billing didn't go through: ${pendingBill.error}`
              : "This job will be billed when everything on it has been sent."
          }
          action={pendingBill.syncStatus === "error" ? "Dismiss" : undefined}
          onPress={
            pendingBill.syncStatus === "error"
              ? async () => {
                  await db.deleteBillRequest(pendingBill.id);
                  refresh();
                }
              : undefined
          }
        />
      ) : null}
      <Card>
        <Text style={[styles.rowSubtitle, { marginTop: 0 }]}>
          {job.clientName}
        </Text>
        <Text style={{ fontSize: 15, color: colors.text, marginTop: 4 }}>
          {rateParts.join(" · ")}
        </Text>
        <View
          style={{
            flexDirection: "row",
            marginTop: 16,
            alignItems: "flex-end",
          }}
        >
          <View style={{ flex: 1 }}>
            <Text style={styles.sectionTitle}>Unbilled</Text>
            <Text
              style={{ fontSize: 30, fontWeight: "800", color: colors.text }}
            >
              {formatMoney(summary?.total || 0, business.currency)}
            </Text>
            <Text style={styles.rowSubtitle}>
              {[...describeSummary(summary), ""].join(" · ")}
              {formatMoney(
                summary?.expensesAmount || 0,
                business.currency,
              )}{" "}
              expenses
            </Text>
          </View>
          <SyncPill status={job.syncStatus} />
        </View>
      </Card>

      <View style={{ flexDirection: "row", gap: 10, marginBottom: 10 }}>
        <Button
          title="Log hours"
          icon="time-outline"
          kind="secondary"
          style={{ flex: 1 }}
          onPress={() =>
            router.push({ pathname: "/hours-edit", params: { jobId: job.id } })
          }
        />
        <Button
          title="Receipt"
          icon="camera-outline"
          kind="secondary"
          style={{ flex: 1 }}
          onPress={() =>
            router.push({ pathname: "/receipt-new", params: { jobId: job.id } })
          }
        />
      </View>
      <Button
        title="Bill this job"
        icon="document-text-outline"
        disabled={!summary?.total || !!pendingBill}
        onPress={() =>
          router.push({ pathname: "/bill-job", params: { jobId: job.id } })
        }
      />
      <Button
        title="Edit job"
        kind="ghost"
        onPress={() =>
          router.push({ pathname: "/job-edit", params: { id: job.id } })
        }
      />

      {invoices && invoices.length > 0 ? (
        <>
          <SectionTitle>Open invoices for {job.clientName}</SectionTitle>
          <Card style={{ paddingVertical: 4 }}>
            {invoices.map((inv, i) => (
              <View key={inv.serverId}>
                {i > 0 ? <Divider /> : null}
                <Row
                  title={inv.invoiceNo || "Invoice"}
                  subtitle={formatShortDate(inv.invoiceDate)}
                  right={formatMoney(inv.total, business.currency)}
                  onPress={() =>
                    router.push({
                      pathname: "/invoice/[id]",
                      params: { id: String(inv.serverId) },
                    })
                  }
                />
              </View>
            ))}
          </Card>
        </>
      ) : null}

      <SectionTitle>Hours</SectionTitle>
      <Card style={{ paddingVertical: 4 }}>
        {(entries || []).length === 0 ? (
          <Text style={[styles.hint, { paddingVertical: 12 }]}>
            No hours logged yet.
          </Text>
        ) : null}
        {(entries || []).map((e, i) => (
          <View key={e.id}>
            {i > 0 ? <Divider /> : null}
            <Row
              title={`${formatDay(e.date)} · ${describeEntry(e)}`}
              subtitle={`${billingLabel(e)}${e.description ? ` · ${e.description}` : ""}`}
              right={formatMoney(getEntryAmount(e, rates), business.currency)}
              badge={
                e.syncStatus !== "synced" ? (
                  <SyncPill status={e.syncStatus} />
                ) : null
              }
              onPress={() =>
                router.push({ pathname: "/hours-edit", params: { id: e.id } })
              }
            />
          </View>
        ))}
      </Card>

      <SectionTitle>Receipts</SectionTitle>
      <Card style={{ paddingVertical: 4 }}>
        {(receipts || []).length === 0 ? (
          <Text style={[styles.hint, { paddingVertical: 12 }]}>
            No receipts on this job yet.
          </Text>
        ) : null}
        {(receipts || []).map((r, i) => (
          <View key={r.id}>
            {i > 0 ? <Divider /> : null}
            <Row
              icon={getReceiptTagOption(r.tag)?.icon || "receipt-outline"}
              title={
                r.description || getReceiptTagOption(r.tag)?.label || "Receipt"
              }
              subtitle={`${formatDay(r.date)}${r.reimbursable ? (r.invoiceServerId ? " · On invoice" : " · Bill to client") : ""}`}
              right={formatMoney(r.amount, business.currency)}
              onPress={() =>
                router.push({ pathname: "/receipt/[id]", params: { id: r.id } })
              }
            />
          </View>
        ))}
      </Card>
    </Screen>
  );
}
