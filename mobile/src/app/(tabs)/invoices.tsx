import React, { useMemo, useState } from "react";
import { View } from "react-native";
import { router } from "expo-router";
import {
  SyncBadge,
  StatusBanners,
  useBusinessSwitcher,
} from "../../components/AppChrome";
import {
  Card,
  Divider,
  EmptyState,
  Row,
  Screen,
  SectionTitle,
  Segmented,
} from "../../components/ui";
import { useApp, useLoad } from "../../lib/AppState";
import * as db from "../../lib/db";
import { formatShortDate } from "../../lib/dates";
import { formatMoney } from "../../lib/money";
import { InvoiceStatus } from "../../components/InvoiceStatus";

export default function InvoicesScreen() {
  const { business, session } = useApp();
  const switcher = useBusinessSwitcher();
  const [filter, setFilter] = useState<"open" | "all">("open");
  const invoices = useLoad(() => db.listInvoices(business.id), [business.id]);
  const billRequests = useLoad(
    () => db.listBillRequests(business.id),
    [business.id],
  );

  const shown = useMemo(
    () =>
      (invoices || []).filter(
        (i) => filter === "all" || (!i.isFullyPaid && !i.isWrittenOff),
      ),
    [invoices, filter],
  );
  const owed = shown.reduce(
    (sum, i) => sum + (i.isWrittenOff ? 0 : i.dueAmount),
    0,
  );

  return (
    <Screen title="Invoices" {...switcher} right={<SyncBadge />}>
      {switcher.modal}
      <StatusBanners />
      <Segmented
        value={filter}
        onChange={setFilter}
        options={[
          { value: "open", label: "Unpaid" },
          { value: "all", label: "All" },
        ]}
      />
      {billRequests && billRequests.length > 0 ? (
        <>
          <SectionTitle>Waiting to send</SectionTitle>
          <Card style={{ paddingVertical: 4 }}>
            {billRequests.map((b, i) => (
              <View key={b.id}>
                {i > 0 ? <Divider /> : null}
                <Row
                  icon="time-outline"
                  title={`Bill ${b.jobName || "job"}`}
                  subtitle={
                    b.error ||
                    (b.invoiceServerId
                      ? "Adds to an open invoice"
                      : "Makes a new draft invoice")
                  }
                  onPress={() =>
                    router.push({
                      pathname: "/job/[id]",
                      params: { id: b.jobId },
                    })
                  }
                />
              </View>
            ))}
          </Card>
        </>
      ) : null}
      {shown.length > 0 ? (
        <SectionTitle>
          {filter === "open"
            ? `Owed to you: ${formatMoney(owed, business.currency)}`
            : "All invoices"}
        </SectionTitle>
      ) : null}
      {invoices && shown.length === 0 ? (
        <EmptyState
          icon="document-text-outline"
          title={filter === "open" ? "No unpaid invoices" : "No invoices yet"}
          body={
            session
              ? "Invoices from ProBooks are kept on the phone so you can see them offline."
              : "Sign in to see your ProBooks invoices here, even offline."
          }
        />
      ) : null}
      {shown.length > 0 ? (
        <Card style={{ paddingVertical: 4 }}>
          {shown.map((inv, i) => (
            <View key={inv.serverId}>
              {i > 0 ? <Divider /> : null}
              <Row
                title={`${inv.invoiceNo || "Invoice"} · ${inv.clientName || ""}`}
                subtitle={`${formatShortDate(inv.invoiceDate)}${
                  inv.dueAmount && !inv.isFullyPaid
                    ? ` · ${formatMoney(inv.dueAmount, business.currency)} due`
                    : ""
                }`}
                right={formatMoney(inv.total, business.currency)}
                badge={<InvoiceStatus invoice={inv} />}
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
      ) : null}
    </Screen>
  );
}
