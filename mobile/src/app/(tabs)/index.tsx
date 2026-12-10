import React, { useEffect, useMemo, useState } from "react";
import { Text, View } from "react-native";
import { router } from "expo-router";
import * as Haptics from "expo-haptics";
import {
  SyncBadge,
  StatusBanners,
  useBusinessSwitcher,
} from "../../components/AppChrome";
import { colors } from "../../components/theme";
import {
  Button,
  Card,
  Divider,
  EmptyState,
  PickerModal,
  Row,
  Screen,
  SectionTitle,
  SyncPill,
  styles,
} from "../../components/ui";
import { useApp, useLoad } from "../../lib/AppState";
import * as db from "../../lib/db";
import { addDays, formatDay, startOfWeek, todayISO } from "../../lib/dates";
import {
  describeEntry,
  formatElapsed,
  formatQuantity,
  getEntryAmount,
  hoursBetween,
  splitHours,
  jobRates,
} from "../../lib/labor";
import { formatMoney } from "../../lib/money";
import { billingLabel } from "../../lib/labels";
import type { Job } from "../../lib/types";

function TimerCard({
  jobs,
}: {
  jobs: Map<string, Job & { clientName: string }>;
}) {
  const { timer, setTimer, business, overtimeAfter, doubleTimeAfter } =
    useApp();
  const [now, setNow] = useState(Date.now());
  const [picking, setPicking] = useState(false);

  useEffect(() => {
    if (!timer) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [timer]);

  const activeJobs = [...jobs.values()].filter((j) => j.status === "active");
  const job = timer ? jobs.get(timer.jobId) : null;

  const stop = () => {
    if (!timer) return;
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    const end = Date.now();
    const hours = hoursBetween(timer.startedAt, end);
    const split = splitHours(
      hours,
      !!job?.overtimeBillable,
      overtimeAfter,
      doubleTimeAfter,
    );
    const hhmm = (ms: number) => {
      const d = new Date(ms);
      return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
    };
    router.push({
      pathname: "/hours-edit",
      params: {
        jobId: timer.jobId,
        quantity: String(split.regular),
        overtime: String(split.overtime),
        doubleTime: String(split.doubleTime),
        startTime: hhmm(timer.startedAt),
        endTime: hhmm(end),
        fromTimer: "1",
      },
    });
  };

  return (
    <Card style={timer ? { backgroundColor: colors.primaryDark } : undefined}>
      {timer ? (
        <>
          <Text style={{ color: colors.onPrimaryMuted, fontWeight: "600" }}>
            {job ? `${job.clientName} · ${job.name}` : "Timer running"}
          </Text>
          <Text
            style={{
              color: colors.onPrimary,
              fontSize: 48,
              fontWeight: "800",
              fontVariant: ["tabular-nums"],
              marginVertical: 6,
            }}
          >
            {formatElapsed(now - timer.startedAt)}
          </Text>
          <View style={{ flexDirection: "row", gap: 10 }}>
            <Button
              title="Stop and save"
              icon="stop"
              onPress={stop}
              style={{ flex: 1 }}
            />
            <Button
              title="Cancel"
              kind="secondary"
              onPress={() => setTimer(null)}
              style={{ paddingHorizontal: 18 }}
            />
          </View>
        </>
      ) : (
        <>
          <Text style={[styles.rowTitle, { fontSize: 18 }]}>Clock in</Text>
          <Text style={[styles.rowSubtitle, { marginBottom: 12 }]}>
            Start a timer on a job. When you stop, hours past{" "}
            {formatQuantity(overtimeAfter)} in a day go in as overtime on jobs
            that bill it.
          </Text>
          <Button
            title="Start timer"
            icon="play"
            onPress={() =>
              activeJobs.length ? setPicking(true) : router.push("/job-edit")
            }
          />
        </>
      )}
      <PickerModal
        visible={picking}
        title="Which job?"
        options={activeJobs.map((j) => ({
          value: j.id,
          label: j.name,
          sublabel: j.clientName,
        }))}
        onPick={(jobId) => {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
          setTimer({ jobId, startedAt: Date.now(), businessId: business.id });
        }}
        onClose={() => setPicking(false)}
      />
    </Card>
  );
}

export default function HoursScreen() {
  const { business } = useApp();
  const switcher = useBusinessSwitcher();
  const from = addDays(todayISO(), -45);
  const entries = useLoad(
    () => db.listTimeEntries(business.id, from),
    [business.id],
  );
  const jobsList = useLoad(() => db.listJobs(business.id), [business.id]);
  const jobs = useMemo(
    () => new Map((jobsList || []).map((j) => [j.id, j])),
    [jobsList],
  );

  const weekStart = startOfWeek(todayISO());
  const week = useMemo(() => {
    const list = (entries || []).filter((e) => e.date >= weekStart);
    let hours = 0;
    let overtime = 0;
    let days = 0;
    let amount = 0;
    for (const e of list) {
      if (e.entryType === "days") days += e.quantity;
      else if (e.entryType === "weeks") days += e.quantity * 5;
      else hours += e.quantity;
      overtime += (e.overtimeHours || 0) + (e.doubleTimeHours || 0);
      const job = jobs.get(e.jobId);
      amount += getEntryAmount(e, jobRates(job));
    }
    return { hours, overtime, days, amount };
  }, [entries, jobs, weekStart]);

  const byDay = useMemo(() => {
    const groups = new Map<string, NonNullable<typeof entries>>();
    for (const e of entries || []) {
      groups.set(e.date, [...(groups.get(e.date) || []), e]);
    }
    return [...groups.entries()];
  }, [entries]);

  return (
    <Screen title="Hours" {...switcher} right={<SyncBadge />}>
      {switcher.modal}
      <StatusBanners />
      <TimerCard jobs={jobs} />

      <Card>
        <Text style={styles.sectionTitle}>This week</Text>
        <View style={{ flexDirection: "row", marginTop: 10 }}>
          {[
            { label: "Hours", value: formatQuantity(week.hours) },
            { label: "Overtime", value: formatQuantity(week.overtime) },
            { label: "Days", value: formatQuantity(week.days) },
          ].map((s) => (
            <View key={s.label} style={{ flex: 1 }}>
              <Text
                style={{ fontSize: 26, fontWeight: "800", color: colors.text }}
              >
                {s.value}
              </Text>
              <Text style={styles.rowSubtitle}>{s.label}</Text>
            </View>
          ))}
        </View>
        <Divider />
        <Text style={[styles.rowSubtitle, { marginTop: 10 }]}>
          Billable this week{" "}
          <Text style={{ color: colors.text, fontWeight: "800" }}>
            {formatMoney(week.amount, business.currency)}
          </Text>
        </Text>
      </Card>

      <Button
        title="Add hours"
        icon="add"
        kind="secondary"
        onPress={() => router.push("/hours-edit")}
        style={{ marginBottom: 8 }}
      />

      {entries && entries.length === 0 ? (
        <EmptyState
          icon="time-outline"
          title="No hours yet"
          body="Log hours or a day rate on a job. You can put them straight on an invoice."
        />
      ) : null}

      {byDay.map(([date, list]) => (
        <View key={date}>
          <SectionTitle>{formatDay(date)}</SectionTitle>
          <Card style={{ paddingVertical: 4 }}>
            {list.map((e, i) => {
              const job = jobs.get(e.jobId);
              const amount = getEntryAmount(e, jobRates(job));
              return (
                <View key={e.id}>
                  {i > 0 ? <Divider /> : null}
                  <Row
                    title={e.jobName || "Job"}
                    subtitle={`${e.clientName || ""} · ${describeEntry(e)}\n${billingLabel(e)}${
                      e.error ? ` · ${e.error}` : ""
                    }`}
                    right={formatMoney(amount, business.currency)}
                    badge={<SyncPill status={e.syncStatus} />}
                    onPress={() =>
                      router.push({
                        pathname: "/hours-edit",
                        params: { id: e.id },
                      })
                    }
                  />
                </View>
              );
            })}
          </Card>
        </View>
      ))}
    </Screen>
  );
}
