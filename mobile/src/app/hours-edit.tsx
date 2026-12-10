import React, { useEffect, useMemo, useState } from "react";
import { Alert, Text, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { colors } from "../components/theme";
import {
  Banner,
  Button,
  Card,
  DateField,
  Field,
  PickerModal,
  Screen,
  Segmented,
  SelectField,
  styles,
} from "../components/ui";
import { useApp, useLoad } from "../lib/AppState";
import * as db from "../lib/db";
import { formatShortDate, todayISO } from "../lib/dates";
import {
  formatQuantity,
  getEntryAmount,
  getJobEntryRate,
  getJobOvertimeRate,
  type EntryType,
} from "../lib/labor";
import { formatMoney, parseOptionalNumber } from "../lib/money";
import type { TimeEntry } from "../lib/types";

type BillChoice = "later" | "new" | "open";

export default function HoursEditScreen() {
  const params = useLocalSearchParams<{
    id?: string;
    jobId?: string;
    quantity?: string;
    overtime?: string;
    fromTimer?: string;
  }>();
  const { business, changed, setTimer } = useApp();
  const jobs = useLoad(() => db.listJobs(business.id), [business.id]);

  const [existing, setExisting] = useState<TimeEntry | null>(null);
  const [jobId, setJobId] = useState(params.jobId || "");
  const [date, setDate] = useState(todayISO());
  const [entryType, setEntryType] = useState<EntryType>("hours");
  const [quantity, setQuantity] = useState(params.quantity || "");
  const [overtime, setOvertime] = useState(
    params.overtime && params.overtime !== "0" ? params.overtime : "",
  );
  const [rate, setRate] = useState("");
  const [overtimeRate, setOvertimeRate] = useState("");
  const [description, setDescription] = useState("");
  const [billChoice, setBillChoice] = useState<BillChoice>("later");
  const [invoiceId, setInvoiceId] = useState("");
  const [picker, setPicker] = useState<"job" | "invoice" | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Editing: load the entry.
  useEffect(() => {
    if (!params.id) return;
    db.getTimeEntry(params.id).then((e) => {
      if (!e) return;
      setExisting(e);
      setJobId(e.jobId);
      setDate(e.date);
      setEntryType(e.entryType);
      setQuantity(formatQuantity(e.quantity));
      setOvertime(e.overtimeHours ? formatQuantity(e.overtimeHours) : "");
      setRate(e.rate !== null ? String(e.rate) : "");
      setOvertimeRate(
        e.overtimeRate && e.overtimeHours ? String(e.overtimeRate) : "",
      );
      setDescription(e.description || "");
      setBillChoice(e.billTo === "new" ? "new" : e.billTo ? "open" : "later");
      setInvoiceId(e.billTo && e.billTo !== "new" ? e.billTo : "");
    });
  }, [params.id]);

  const job = useMemo(
    () => jobs?.find((j) => j.id === jobId) || null,
    [jobs, jobId],
  );
  const clientServerId = useLoad(
    async () =>
      job ? ((await db.getClient(job.clientId))?.serverId ?? null) : null,
    [job?.clientId],
  );
  const openInvoices = useLoad(
    () =>
      clientServerId
        ? db.listOpenInvoicesForClient(business.id, clientServerId)
        : Promise.resolve([]),
    [business.id, clientServerId],
  );

  const billed = !!existing?.invoiceServerId;
  const jobRates = {
    hourlyRate: job?.hourlyRate,
    dayRate: job?.dayRate,
    overtimeBillable: !!job?.overtimeBillable,
    overtimeRate: job?.overtimeRate,
  };
  const q = parseOptionalNumber(quantity);
  const ot = entryType === "hours" ? parseOptionalNumber(overtime) : 0;
  const r = parseOptionalNumber(rate);
  const otr = parseOptionalNumber(overtimeRate);
  const amount = getEntryAmount(
    {
      entryType,
      quantity: Number(q) || 0,
      overtimeHours: Number(ot) || 0,
      rate: r === null || Number.isNaN(r) ? null : r,
      overtimeRate: otr === null || Number.isNaN(otr) ? null : otr,
    },
    jobRates,
  );
  const defaultRate = job ? getJobEntryRate(jobRates, entryType) : 0;
  const defaultOtRate = job ? getJobOvertimeRate(jobRates) : 0;
  const invoice = openInvoices?.find((i) => String(i.serverId) === invoiceId);

  const save = async () => {
    if (!job) return setError("Pick a job.");
    if (
      Number.isNaN(q) ||
      Number.isNaN(ot) ||
      Number.isNaN(r) ||
      Number.isNaN(otr)
    ) {
      return setError("Check the numbers: only digits and a decimal point.");
    }
    if (!(Number(q) > 0) && !(Number(ot) > 0)) {
      return setError(
        entryType === "days"
          ? "Enter the days worked."
          : "Enter the hours worked.",
      );
    }
    if (!(r ?? defaultRate)) {
      return setError(
        entryType === "days"
          ? "This job has no day rate. Enter a rate, or add one to the job."
          : "This job has no hourly rate. Enter a rate, or add one to the job.",
      );
    }
    if (billChoice === "open" && !invoiceId)
      return setError("Pick the invoice.");

    const now = db.nowISO();
    const entry: TimeEntry = {
      id: existing?.id || db.newId(),
      businessId: business.id,
      jobId: job.id,
      date,
      entryType,
      quantity: Number(q) || 0,
      overtimeHours: entryType === "hours" ? Number(ot) || 0 : 0,
      rate: r,
      overtimeRate: entryType === "hours" && Number(ot) > 0 ? otr : null,
      description: description.trim() || null,
      billTo:
        billChoice === "new" ? "new" : billChoice === "open" ? invoiceId : "",
      serverId: existing?.serverId ?? null,
      invoiceServerId: existing?.invoiceServerId ?? null,
      syncStatus: existing?.serverId ? "dirty" : "pending",
      error: null,
      createdAt: existing?.createdAt || now,
      updatedAt: now,
    };
    await db.saveTimeEntry(entry);
    if (params.fromTimer) await setTimer(null);
    changed();
    router.back();
  };

  const remove = () => {
    if (!existing) return;
    Alert.alert("Delete these hours?", undefined, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: async () => {
          await db.deleteTimeEntry(existing);
          changed();
          router.back();
        },
      },
    ]);
  };

  return (
    <Screen edges={["bottom"]}>
      {billed ? (
        <Banner
          tone="primary"
          text="These hours are on an invoice already. Change them on the invoice in ProBooks."
        />
      ) : null}
      {error ? <Banner tone="danger" text={error} /> : null}

      <SelectField
        label="Job"
        value={job ? `${job.name} · ${job.clientName}` : null}
        placeholder="Pick a job"
        onPress={() => !billed && setPicker("job")}
      />
      <DateField label="Date" value={date} onChange={setDate} />
      <Segmented
        value={entryType}
        onChange={setEntryType}
        options={[
          { value: "hours", label: "Hourly" },
          { value: "days", label: "Day rate" },
        ]}
      />
      <View style={{ flexDirection: "row", gap: 12 }}>
        <Field
          style={{ flex: 1 }}
          label={entryType === "days" ? "Days" : "Hours"}
          value={quantity}
          onChangeText={setQuantity}
          keyboardType="decimal-pad"
          placeholder={entryType === "days" ? "1" : "8"}
          editable={!billed}
        />
        {entryType === "hours" ? (
          <Field
            style={{ flex: 1 }}
            label="Overtime hours"
            value={overtime}
            onChangeText={setOvertime}
            keyboardType="decimal-pad"
            placeholder="0"
            editable={!billed}
          />
        ) : null}
      </View>
      {entryType === "hours" &&
      Number(ot) > 0 &&
      job &&
      !job.overtimeBillable &&
      !otr ? (
        <Banner
          tone="warning"
          text="This job doesn't bill overtime. Enter an overtime rate to bill it anyway."
        />
      ) : null}
      <View style={{ flexDirection: "row", gap: 12 }}>
        <Field
          style={{ flex: 1 }}
          label={entryType === "days" ? "Day rate" : "Hourly rate"}
          value={rate}
          onChangeText={setRate}
          keyboardType="decimal-pad"
          placeholder={defaultRate ? String(defaultRate) : "Rate"}
          hint={defaultRate ? "Blank uses the job rate" : undefined}
          editable={!billed}
        />
        {entryType === "hours" && Number(ot) > 0 ? (
          <Field
            style={{ flex: 1 }}
            label="Overtime rate"
            value={overtimeRate}
            onChangeText={setOvertimeRate}
            keyboardType="decimal-pad"
            placeholder={defaultOtRate ? String(defaultOtRate) : "Rate"}
            hint={defaultOtRate ? "Blank uses the job rate" : undefined}
            editable={!billed}
          />
        ) : null}
      </View>
      <Field
        label="Notes"
        value={description}
        onChangeText={setDescription}
        placeholder="Load-in, show, strike..."
        editable={!billed}
      />

      {!billed ? (
        <>
          <Text style={styles.label}>Put on an invoice</Text>
          <Segmented
            value={billChoice}
            onChange={setBillChoice}
            options={[
              { value: "later", label: "Later" },
              { value: "new", label: "New invoice" },
              { value: "open", label: "Open invoice" },
            ]}
          />
          {billChoice === "new" ? (
            <Text style={[styles.hint, { marginTop: -8, marginBottom: 16 }]}>
              A draft invoice for the client is made when this sends. Other
              hours on the same job marked "New invoice" go on it too.
            </Text>
          ) : null}
          {billChoice === "open" ? (
            <SelectField
              label="Invoice"
              value={
                invoice
                  ? `${invoice.invoiceNo} · ${formatShortDate(invoice.invoiceDate)} · ${formatMoney(invoice.total, business.currency)}`
                  : null
              }
              placeholder={
                clientServerId
                  ? openInvoices && openInvoices.length === 0
                    ? "No open invoices for this client"
                    : "Pick an invoice"
                  : "Sync the client first"
              }
              onPress={() => setPicker("invoice")}
            />
          ) : null}
        </>
      ) : null}

      <Card
        style={{
          flexDirection: "row",
          justifyContent: "space-between",
          alignItems: "center",
        }}
      >
        <Text style={styles.rowSubtitle}>Bills</Text>
        <Text style={{ fontSize: 24, fontWeight: "800", color: colors.text }}>
          {formatMoney(amount, business.currency)}
        </Text>
      </Card>

      {!billed ? (
        <Button title="Save hours" icon="checkmark" onPress={save} />
      ) : null}
      {existing && !billed ? (
        <Button
          title="Delete"
          kind="danger"
          onPress={remove}
          style={{ marginTop: 12 }}
        />
      ) : null}

      <PickerModal
        visible={picker === "job"}
        title="Job"
        options={(jobs || [])
          .filter((j) => j.status === "active" || j.id === jobId)
          .map((j) => ({ value: j.id, label: j.name, sublabel: j.clientName }))}
        selected={jobId}
        onPick={(id) => {
          setJobId(id);
          setInvoiceId("");
        }}
        onClose={() => setPicker(null)}
        footer={
          <Button
            title="New job"
            icon="add"
            kind="secondary"
            onPress={() => {
              setPicker(null);
              router.push("/job-edit");
            }}
          />
        }
      />
      <PickerModal
        visible={picker === "invoice"}
        title="Open invoices"
        options={(openInvoices || []).map((i) => ({
          value: String(i.serverId),
          label: `${i.invoiceNo || "Invoice"} · ${formatMoney(i.total, business.currency)}`,
          sublabel: `${formatShortDate(i.invoiceDate)}${i.isDelivered ? "" : " · draft"}`,
        }))}
        selected={invoiceId}
        onPick={setInvoiceId}
        onClose={() => setPicker(null)}
      />
    </Screen>
  );
}
