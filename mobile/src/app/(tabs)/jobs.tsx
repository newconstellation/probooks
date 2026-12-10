import React, { useMemo, useState } from "react";
import { View } from "react-native";
import { router } from "expo-router";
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
  Row,
  Screen,
  SectionTitle,
  Segmented,
  SyncPill,
} from "../../components/ui";
import { useApp, useLoad } from "../../lib/AppState";
import * as db from "../../lib/db";
import { formatQuantity } from "../../lib/labor";
import { formatMoney } from "../../lib/money";
import { summarizeJobs } from "../../lib/summary";

export default function JobsScreen() {
  const { business } = useApp();
  const switcher = useBusinessSwitcher();
  const [filter, setFilter] = useState<"active" | "completed">("active");
  const jobs = useLoad(() => db.listJobs(business.id), [business.id]);
  const entries = useLoad(
    () => db.listUnbilledEntries(business.id),
    [business.id],
  );
  const receipts = useLoad(
    () => db.listUnbilledJobReceipts(business.id),
    [business.id],
  );

  const summaries = useMemo(
    () =>
      summarizeJobs(
        (jobs || []).map((j) => ({
          ...j,
          overtimeBillable: !!j.overtimeBillable,
        })),
        entries || [],
        receipts || [],
      ),
    [jobs, entries, receipts],
  );

  const byClient = useMemo(() => {
    const groups = new Map<string, NonNullable<typeof jobs>>();
    for (const job of (jobs || []).filter((j) => j.status === filter)) {
      const key = job.clientName || "Client";
      groups.set(key, [...(groups.get(key) || []), job]);
    }
    return [...groups.entries()];
  }, [jobs, filter]);

  return (
    <Screen title="Jobs" {...switcher} right={<SyncBadge />}>
      {switcher.modal}
      <StatusBanners />
      <Segmented
        value={filter}
        onChange={setFilter}
        options={[
          { value: "active", label: "Active" },
          { value: "completed", label: "Completed" },
        ]}
      />
      <Button
        title="New job"
        icon="add"
        kind="secondary"
        onPress={() => router.push("/job-edit")}
        style={{ marginBottom: 8 }}
      />
      {jobs && byClient.length === 0 ? (
        <EmptyState
          icon="briefcase-outline"
          title={filter === "active" ? "No active jobs" : "No completed jobs"}
          body="Jobs from ProBooks show up here after you sign in. You can also add one on the phone."
        />
      ) : null}
      {byClient.map(([clientName, list]) => (
        <View key={clientName}>
          <SectionTitle>{clientName}</SectionTitle>
          <Card style={{ paddingVertical: 4 }}>
            {list.map((job, i) => {
              const s = summaries.get(job.id);
              const parts = [
                s?.hours ? `${formatQuantity(s.hours)} hrs` : null,
                s?.overtime ? `${formatQuantity(s.overtime)} OT` : null,
                s?.days ? `${formatQuantity(s.days)} days` : null,
              ].filter(Boolean);
              return (
                <View key={job.id}>
                  {i > 0 ? <Divider /> : null}
                  <Row
                    icon="briefcase-outline"
                    iconColor={colors.primary}
                    title={job.name}
                    subtitle={
                      parts.length
                        ? `Unbilled: ${parts.join(" · ")}`
                        : "Nothing unbilled"
                    }
                    right={
                      s?.total ? formatMoney(s.total, business.currency) : null
                    }
                    badge={
                      job.syncStatus !== "synced" ? (
                        <SyncPill status={job.syncStatus} />
                      ) : null
                    }
                    onPress={() =>
                      router.push({
                        pathname: "/job/[id]",
                        params: { id: job.id },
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
