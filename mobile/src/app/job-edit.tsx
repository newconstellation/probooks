import React, { useEffect, useState } from "react";
import { View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import {
  Banner,
  Button,
  Field,
  PickerModal,
  Screen,
  Segmented,
  SelectField,
  ToggleRow,
} from "../components/ui";
import { useApp, useLoad } from "../lib/AppState";
import * as db from "../lib/db";
import {
  DEFAULT_DOUBLE_TIME_MULTIPLIER,
  DEFAULT_OVERTIME_MULTIPLIER,
} from "../lib/labor";
import { parseOptionalNumber } from "../lib/money";
import type { Job } from "../lib/types";

const NEW_CLIENT = "__new__";

export default function JobEditScreen() {
  const params = useLocalSearchParams<{ id?: string }>();
  const { business, changed } = useApp();
  const clients = useLoad(() => db.listClients(business.id), [business.id]);

  const [existing, setExisting] = useState<Job | null>(null);
  const [clientId, setClientId] = useState("");
  const [newClientName, setNewClientName] = useState("");
  const [name, setName] = useState("");
  const [hourlyRate, setHourlyRate] = useState("");
  const [dayRate, setDayRate] = useState("");
  const [overtimeBillable, setOvertimeBillable] = useState(false);
  const [overtimeRate, setOvertimeRate] = useState("");
  const [weekRate, setWeekRate] = useState("");
  const [perDiemRate, setPerDiemRate] = useState("");
  const [doubleTimeRate, setDoubleTimeRate] = useState("");
  const [notes, setNotes] = useState("");
  const [status, setStatus] = useState<"active" | "completed">("active");
  const [picking, setPicking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!params.id) return;
    db.getJob(params.id).then((job) => {
      if (!job) return;
      setExisting(job);
      setClientId(job.clientId);
      setName(job.name);
      setHourlyRate(job.hourlyRate !== null ? String(job.hourlyRate) : "");
      setDayRate(job.dayRate !== null ? String(job.dayRate) : "");
      setOvertimeBillable(!!job.overtimeBillable);
      setOvertimeRate(
        job.overtimeRate !== null ? String(job.overtimeRate) : "",
      );
      const str = (v: number | null | undefined) =>
        v === null || v === undefined ? "" : String(v);
      setWeekRate(str(job.weekRate));
      setPerDiemRate(str(job.perDiemRate));
      setDoubleTimeRate(str(job.doubleTimeRate));
      setNotes(job.notes || "");
      setStatus(job.status);
    });
  }, [params.id]);

  const client = clients?.find((c) => c.id === clientId);
  const hourly = parseOptionalNumber(hourlyRate);
  const otPlaceholder =
    hourly && !Number.isNaN(hourly)
      ? `${Math.round(hourly * DEFAULT_OVERTIME_MULTIPLIER * 100) / 100} (1.5x)`
      : "1.5x hourly";
  const dtPlaceholder =
    hourly && !Number.isNaN(hourly)
      ? `${Math.round(hourly * DEFAULT_DOUBLE_TIME_MULTIPLIER * 100) / 100} (2x)`
      : "2x hourly";

  const save = async () => {
    const day = parseOptionalNumber(dayRate);
    const ot = parseOptionalNumber(overtimeRate);
    const week = parseOptionalNumber(weekRate);
    const perDiem = parseOptionalNumber(perDiemRate);
    const dt = parseOptionalNumber(doubleTimeRate);
    if (!clientId) return setError("Pick the client.");
    if (clientId === NEW_CLIENT && !newClientName.trim())
      return setError("Enter the client's name.");
    if (!name.trim()) return setError("Name the job.");
    if ([hourly, day, ot, week, perDiem, dt].some((v) => Number.isNaN(v))) {
      return setError("Check the rates: only digits and a decimal point.");
    }
    let finalClientId = clientId;
    if (clientId === NEW_CLIENT) {
      finalClientId = (await db.createLocalClient(business.id, newClientName))
        .id;
    }
    await db.saveJob({
      id: existing?.id || db.newId(),
      businessId: business.id,
      serverId: existing?.serverId ?? null,
      clientId: finalClientId,
      name: name.trim(),
      status,
      hourlyRate: hourly,
      dayRate: day,
      overtimeBillable: overtimeBillable ? 1 : 0,
      overtimeRate: overtimeBillable ? ot : null,
      weekRate: week,
      perDiemRate: perDiem,
      doubleTimeRate: overtimeBillable ? dt : null,
      notes: notes.trim() || null,
      syncStatus: existing?.serverId ? "dirty" : "pending",
      error: null,
    });
    changed();
    router.back();
  };

  return (
    <Screen edges={["bottom"]}>
      {error ? <Banner tone="danger" text={error} /> : null}
      <SelectField
        label="Client"
        value={clientId === NEW_CLIENT ? "New client" : client?.name}
        placeholder="Pick a client"
        onPress={() => !existing?.serverId && setPicking(true)}
        hint={
          existing?.serverId
            ? "Change the client of a job on the web."
            : undefined
        }
      />
      {clientId === NEW_CLIENT ? (
        <Field
          label="New client name"
          value={newClientName}
          onChangeText={setNewClientName}
          placeholder="Venue, band or company"
          autoFocus
        />
      ) : null}
      <Field
        label="Job name"
        value={name}
        onChangeText={setName}
        placeholder="Spring tour"
      />
      <View style={{ flexDirection: "row", gap: 12 }}>
        <Field
          style={{ flex: 1 }}
          label="Hourly rate"
          value={hourlyRate}
          onChangeText={setHourlyRate}
          keyboardType="decimal-pad"
          placeholder="0.00"
        />
        <Field
          style={{ flex: 1 }}
          label="Day rate"
          value={dayRate}
          onChangeText={setDayRate}
          keyboardType="decimal-pad"
          placeholder="0.00"
        />
      </View>
      <View style={{ flexDirection: "row", gap: 12 }}>
        <Field
          style={{ flex: 1 }}
          label="Week rate"
          value={weekRate}
          onChangeText={setWeekRate}
          keyboardType="decimal-pad"
          placeholder="0.00"
        />
        <Field
          style={{ flex: 1 }}
          label="Per diem (a day)"
          value={perDiemRate}
          onChangeText={setPerDiemRate}
          keyboardType="decimal-pad"
          placeholder="0.00"
        />
      </View>
      <ToggleRow
        label="Bill overtime"
        hint="Overtime hours bill at the overtime rate."
        value={overtimeBillable}
        onChange={setOvertimeBillable}
      />
      {overtimeBillable ? (
        <Field
          label="Overtime rate"
          value={overtimeRate}
          onChangeText={setOvertimeRate}
          keyboardType="decimal-pad"
          placeholder={otPlaceholder}
          hint="Leave blank for 1.5x the hourly rate."
        />
      ) : null}
      {overtimeBillable ? (
        <Field
          label="Double time rate"
          value={doubleTimeRate}
          onChangeText={setDoubleTimeRate}
          keyboardType="decimal-pad"
          placeholder={dtPlaceholder}
          hint="Leave blank for 2x the hourly rate."
        />
      ) : null}
      <Field
        label="Notes"
        value={notes}
        onChangeText={setNotes}
        placeholder="Optional"
        multiline
      />
      {existing ? (
        <Segmented
          value={status}
          onChange={setStatus}
          options={[
            { value: "active", label: "Active" },
            { value: "completed", label: "Completed" },
          ]}
        />
      ) : null}
      <Button title="Save job" icon="checkmark" onPress={save} />

      <PickerModal
        visible={picking}
        title="Client"
        options={[
          { value: NEW_CLIENT, label: "+ New client" },
          ...(clients || []).map((c) => ({ value: c.id, label: c.name })),
        ]}
        selected={clientId}
        onPick={setClientId}
        onClose={() => setPicking(false)}
      />
    </Screen>
  );
}
