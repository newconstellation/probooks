import React from "react";
import { View } from "react-native";
import { router } from "expo-router";
import {
  SyncBadge,
  StatusBanners,
  useBusinessSwitcher,
} from "../../components/AppChrome";
import { colors } from "../../components/theme";
import { ReceiptImage } from "../../components/ReceiptImage";
import {
  Button,
  Card,
  Divider,
  EmptyState,
  Row,
  Screen,
  SyncPill,
} from "../../components/ui";
import { useApp, useLoad } from "../../lib/AppState";
import * as db from "../../lib/db";
import { formatDay } from "../../lib/dates";
import { formatMoney } from "../../lib/money";
import { getReceiptTagOption } from "../../lib/receiptTags";

export default function ReceiptsScreen() {
  const { business } = useApp();
  const switcher = useBusinessSwitcher();
  const receipts = useLoad(() => db.listReceipts(business.id), [business.id]);

  return (
    <Screen title="Receipts" {...switcher} right={<SyncBadge />}>
      {switcher.modal}
      <StatusBanners />
      <Button
        title="Snap a receipt"
        icon="camera"
        onPress={() => router.push("/receipt-new")}
        style={{ marginBottom: 16, minHeight: 60 }}
      />
      {receipts && receipts.length === 0 ? (
        <EmptyState
          icon="receipt-outline"
          title="No receipts yet"
          body="Snap a receipt, tag it, and it's filed in ProBooks with the photo. It works offline too."
        />
      ) : null}
      {receipts && receipts.length > 0 ? (
        <Card style={{ paddingVertical: 4 }}>
          {receipts.map((r, i) => {
            const tag = getReceiptTagOption(r.tag);
            const billed = r.reimbursable
              ? r.invoiceNo
                ? `On ${r.invoiceNo}`
                : `Bill to ${r.clientName || "client"}${r.jobName ? ` · ${r.jobName}` : ""}`
              : null;
            return (
              <View
                key={r.id}
                style={{ flexDirection: "row", alignItems: "center" }}
              >
                {r.photoUri ? (
                  <ReceiptImage
                    compact
                    uri={r.photoUri}
                    style={{
                      width: 44,
                      height: 56,
                      borderRadius: 8,
                      marginRight: 12,
                      backgroundColor: colors.border,
                    }}
                  />
                ) : null}
                <View style={{ flex: 1 }}>
                  {i > 0 ? <Divider /> : null}
                  <Row
                    title={r.description || tag?.label || "Receipt"}
                    subtitle={[formatDay(r.date), tag?.label, billed]
                      .filter(Boolean)
                      .join(" · ")}
                    right={formatMoney(r.amount, business.currency)}
                    badge={<SyncPill status={r.syncStatus} />}
                    onPress={() =>
                      router.push({
                        pathname: "/receipt/[id]",
                        params: { id: r.id },
                      })
                    }
                  />
                </View>
              </View>
            );
          })}
        </Card>
      ) : null}
    </Screen>
  );
}
