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
  TimeField,
  ToggleRow,
  styles,
} from "../components/ui";
import { useApp, useLoad } from "../lib/AppState";
import * as db from "../lib/db";
import { formatShortDate, todayISO } from "../lib/dates";
import {
  formatQuantity,
  getEntryAmount,
  getJobDoubleTimeRate,
  getJobEntryRate,
  getJobOvertimeRate,
  hoursBetweenTimes,
  jobRates,
  splitHours,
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
    doubleTime?: string;
    startTime?: string;
    endTime?: string;
    fromTimer?: string;
  }>();
  const { business, changed, setTimer, overtimeAfter, doubleTimeAfter } =
    useApp();
  const jobs = useLoad(() => db.listJobs(business.id), [business.id]);

  const [existing, setExisting] = useState<TimeEntry | null>(null);
  const [jobId, setJobId] = useState(params.jobId || "");
  const [date, setDate] = useState(todayISO());
  const [entryType, setEntryType] = useState<EntryType>("hours");
  const [quantity, setQuantity] = useState(params.quantity || "");
  const [overtime, setOvertime] = useState(
    params.overtime && params.overtime !== "0" ? params.overtime : "",
  );
  const [doubleTime, setDoubleTime] = useState(
    params.doubleTime && params.doubleTime !== "0" ? params.doubleTime : "",
  );
  const [startTime, setStartTime] = useState(params.startTime || "");
  const [endTime, setEndTime] = useState(params.endTime || "");
  const [rate, setRate] = useState("");
  const [rateTouched, setRateTouched] = useState(false);
  const [overtimeRate, setOvertimeRate] = useState("");
  const [doubleTimeRate, setDoubleTimeRate] = useState("");
  const [perDiem, setPerDiem] = useState(false);
  const [perDiemDays, setPerDiemDays] = useState("1");
  const [perDiemRate, setPerDiemRate] = useState("");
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
      setDoubleTime(e.doubleTimeHours ? formatQuantity(e.doubleTimeHours) : "");
      setDoubleTimeRate(
        e.doubleTimeRate && e.doubleTimeHours ? String(e.doubleTimeRate) : "",
      );
      setPerDiem(e.perDiemDays > 0);
      setPerDiemDays(e.perDiemDays > 0 ? formatQuantity(e.perDiemDays) : "1");
      setPerDiemRate(
        e.perDiemRate && e.perDiemDays ? String(e.perDiemRate) : "",
      );
      setStartTime(e.startTime || "");
      setEndTime(e.endTime || "");
      setRateTouched(true);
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
  const billedInvoice = useLoad(
    async () =>
      existing?.invoiceServerId
        ? db.getInvoice(business.id, existing.invoiceServerId)
        : null,
    [business.id, existing?.invoiceServerId],
  );
  const rates = jobRates(job);

  // A new entry starts with the job's rate filled in, and a day or week
  // starts at 1. Picking another job or type refills them until the rate
  // is typed over.
  useEffect(() => {
    if (!job || rateTouched) return;
    const jobRate = getJobEntryRate(rates, entryType);
    setRate(jobRate ? String(jobRate) : "");
  }, [job?.id, entryType]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!job || perDiemRate) return;
    if (job.perDiemRate) setPerDiemRate(String(job.perDiemRate));
  }, [job?.id, perDiem]); // eslint-disable-line react-hooks/exhaustive-deps

  const changeType = (type: EntryType) => {
    setEntryType(type);
    if (type !== "hours") {
      setQuantity("1");
      setOvertime("");
      setDoubleTime("");
    } else if (startTime && endTime) {
      applyTimes(startTime, endTime);
    } else {
      setQuantity("");
    }
    if (!rateTouched || type !== entryType) {
      const jobRate = getJobEntryRate(rates, type);
      setRate(jobRate ? String(jobRate) : "");
      setRateTouched(false);
    }
  };

  // Start and end times fill in the hours, split into overtime and double
  // time by the thresholds in Settings.
  const applyTimes = (start: string, end: string) => {
    if (!start || !end) return;
    const total = hoursBetweenTimes(start, end);
    const split = splitHours(
      total,
      !!job?.overtimeBillable,
      overtimeAfter,
      doubleTimeAfter,
    );
    setQuantity(formatQuantity(split.regular));
    setOvertime(split.overtime ? formatQuantity(split.overtime) : "");
    setDoubleTime(split.doubleTime ? formatQuantity(split.doubleTime) : "");
  };
  const changeStart = (value: string) => {
    setStartTime(value);
    applyTimes(value, endTime);
  };
  const changeEnd = (value: string) => {
    setEndTime(value);
    applyTimes(startTime, value);
  };

  const hourly = entryType === "hours";
  const q = parseOptionalNumber(quantity);
  const ot = hourly ? parseOptionalNumber(overtime) : 0;
  const dt = hourly ? parseOptionalNumber(doubleTime) : 0;
  const r = parseOptionalNumber(rate);
  const otr = parseOptionalNumber(overtimeRate);
  const dtr = parseOptionalNumber(doubleTimeRate);
  const pdd = perDiem ? parseOptionalNumber(perDiemDays) : 0;
  const pdr = parseOptionalNumber(perDiemRate);
  const clean = (v: number | null) =>
    v === null || Number.isNaN(v) ? null : v;
  const amount = getEntryAmount(
    {
      entryType,
      quantity: Number(q) || 0,
      overtimeHours: Number(ot) || 0,
      rate: clean(r),
      overtimeRate: clean(otr),
      doubleTimeHours: Number(dt) || 0,
      doubleTimeRate: clean(dtr),
      perDiemDays: Number(pdd) || 0,
      perDiemRate: clean(pdr),
    },
    rates,
  );
  const defaultRate = job ? getJobEntryRate(rates, entryType) : 0;
  const defaultOtRate = job ? getJobOvertimeRate(rates) : 0;
  const defaultDtRate = job ? getJobDoubleTimeRate(rates) : 0;
  const showDoubleTime =
    hourly && (doubleTimeAfter > 0 || Number(dt) > 0 || !!job?.doubleTimeRate);
  const typeLabel =
    entryType === "days" ? "day" : entryType === "weeks" ? "week" : "hourly";
  const invoice = openInvoices?.find((i) => String(i.serverId) === invoiceId);

  const save = async () => {
    if (!job) return setError("Pick a job.");
    if ([q, ot, dt, r, otr, dtr, pdd, pdr].some((v) => Number.isNaN(v))) {
      return setError("Check the numbers: only digits and a decimal point.");
    }
    if (
      !(Number(q) > 0) &&
      !(Number(ot) > 0) &&
      !(Number(dt) > 0) &&
      !(Number(pdd) > 0)
    ) {
      return setError(
        entryType === "days"
          ? "Enter the days worked."
          : entryType === "weeks"
            ? "Enter the weeks worked."
            : "Enter the hours worked.",
      );
    }
    if (Number(q) > 0 && !(r ?? defaultRate)) {
      return setError(
        `This job has no ${typeLabel} rate. Enter a rate, or add one to the job.`,
      );
    }
    if (Number(pdd) > 0 && !(pdr ?? job.perDiemRate)) {
      return setError("Enter the per diem rate, or add one to the job.");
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
      overtimeHours: hourly ? Number(ot) || 0 : 0,
      rate: r,
      overtimeRate: hourly && Number(ot) > 0 ? otr : null,
      doubleTimeHours: hourly ? Number(dt) || 0 : 0,
      doubleTimeRate: hourly && Number(dt) > 0 ? dtr : null,
      perDiemDays: Number(pdd) || 0,
      perDiemRate: Number(pdd) > 0 ? pdr : null,
      startTime: hourly && startTime ? startTime : null,
      endTime: hourly && endTime ? endTime : null,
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
    Alert.alert(
      "Delete these hours?",
      billed ? "They come off the invoice too." : undefined,
      [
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
      ],
    );
  };

  return (
    <Screen edges={["bottom"]}>
      {billed ? (
        <Banner
          tone="primary"
          text={`These hours are on ${
            billedInvoice?.invoiceNo
              ? `invoice ${billedInvoice.invoiceNo}`
              : "an invoice"
          }. Saving a change updates the invoice too.`}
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
        onChange={changeType}
        options={[
          { value: "hours", label: "Hourly" },
          { value: "days", label: "Day" },
          { value: "weeks", label: "Week" },
        ]}
      />
      {hourly ? (
        <View style={{ flexDirection: "row", gap: 12 }}>
          <View style={{ flex: 1 }}>
            <TimeField label="Start" value={startTime} onChange={changeStart} />
          </View>
          <View style={{ flex: 1 }}>
            <TimeField label="End" value={endTime} onChange={changeEnd} />
          </View>
        </View>
      ) : null}
      <View style={{ flexDirection: "row", gap: 12 }}>
        <Field
          style={{ flex: 1 }}
          label={
            entryType === "days"
              ? "Days"
              : entryType === "weeks"
                ? "Weeks"
                : "Hours"
          }
          value={quantity}
          onChangeText={setQuantity}
          keyboardType="decimal-pad"
          placeholder={hourly ? "8" : "1"}
          editable
        />
        <Field
          style={{ flex: 1 }}
          label={`${typeLabel[0].toUpperCase()}${typeLabel.slice(1)} rate`}
          value={rate}
          onChangeText={(v) => {
            setRate(v);
            setRateTouched(true);
          }}
          keyboardType="decimal-pad"
          placeholder={defaultRate ? String(defaultRate) : "Rate"}
          editable
        />
      </View>
      {hourly ? (
        <View style={{ flexDirection: "row", gap: 12 }}>
          <Field
            style={{ flex: 1 }}
            label="Overtime hours"
            value={overtime}
            onChangeText={setOvertime}
            keyboardType="decimal-pad"
            placeholder="0"
            editable
          />
          {Number(ot) > 0 ? (
            <Field
              style={{ flex: 1 }}
              label="Overtime rate"
              value={overtimeRate}
              onChangeText={setOvertimeRate}
              keyboardType="decimal-pad"
              placeholder={defaultOtRate ? String(defaultOtRate) : "Rate"}
              hint={defaultOtRate ? "Blank uses the job rate" : undefined}
              editable
            />
          ) : (
            <View style={{ flex: 1 }} />
          )}
        </View>
      ) : null}
      {showDoubleTime ? (
        <View style={{ flexDirection: "row", gap: 12 }}>
          <Field
            style={{ flex: 1 }}
            label="Double time hours"
            value={doubleTime}
            onChangeText={setDoubleTime}
            keyboardType="decimal-pad"
            placeholder="0"
            editable
          />
          {Number(dt) > 0 ? (
            <Field
              style={{ flex: 1 }}
              label="Double time rate"
              value={doubleTimeRate}
              onChangeText={setDoubleTimeRate}
              keyboardType="decimal-pad"
              placeholder={defaultDtRate ? String(defaultDtRate) : "Rate"}
              hint={defaultDtRate ? "Blank uses the job rate" : undefined}
              editable
            />
          ) : (
            <View style={{ flex: 1 }} />
          )}
        </View>
      ) : null}
      {hourly &&
      (Number(ot) > 0 || Number(dt) > 0) &&
      job &&
      !job.overtimeBillable &&
      !otr &&
      !dtr ? (
        <Banner
          tone="warning"
          text="This job doesn't bill overtime. Enter a rate to bill it anyway."
        />
      ) : null}
      <ToggleRow
        label="Per diem"
        hint={
          job?.perDiemRate
            ? `${formatMoney(job.perDiemRate, business.currency)} a day on this job`
            : "A daily allowance billed with this work"
        }
        value={perDiem}
        onChange={setPerDiem}
      />
      {perDiem ? (
        <View style={{ flexDirection: "row", gap: 12 }}>
          <Field
            style={{ flex: 1 }}
            label="Per diem days"
            value={perDiemDays}
            onChangeText={setPerDiemDays}
            keyboardType="decimal-pad"
            placeholder="1"
            editable
          />
          <Field
            style={{ flex: 1 }}
            label="Per diem rate"
            value={perDiemRate}
            onChangeText={setPerDiemRate}
            keyboardType="decimal-pad"
            placeholder="0.00"
            editable
          />
        </View>
      ) : null}
      <Field
        label="Notes"
        value={description}
        onChangeText={setDescription}
        placeholder="Load-in, show, strike..."
        editable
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

      <Button
        title={existing ? "Update" : "Save hours"}
        icon="checkmark"
        onPress={save}
      />
      {existing ? (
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
