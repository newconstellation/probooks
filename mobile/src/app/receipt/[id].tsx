import React, { useMemo, useState } from "react";
import { Alert, Pressable, Text, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { colors, radius } from "../../components/theme";
import {
  Banner,
  Button,
  Card,
  PickerModal,
  Row,
  Screen,
  SelectField,
  SyncPill,
  styles,
} from "../../components/ui";
import { useApp, useLoad } from "../../lib/AppState";
import * as db from "../../lib/db";
import { formatDay } from "../../lib/dates";
import { formatMoney } from "../../lib/money";
import { deleteReceiptPhoto } from "../../lib/photos";
import { ReceiptImage } from "../../components/ReceiptImage";
import { ReceiptViewer } from "../../components/ReceiptViewer";
import {
  CATEGORY_ACCOUNT_TYPES,
  getReceiptTagOption,
  PAID_FROM_ACCOUNT_TYPES,
} from "../../lib/receiptTags";

export default function ReceiptScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { business, changed } = useApp();
  const receipt = useLoad(() => db.getReceipt(id), [id]);
  const accounts = useLoad(() => db.listAccounts(business.id), [business.id]);
  const job = useLoad(
    () => (receipt?.jobId ? db.getJob(receipt.jobId) : Promise.resolve(null)),
    [receipt?.jobId],
  );
  const client = useLoad(
    () =>
      receipt?.clientId
        ? db.getClient(receipt.clientId)
        : Promise.resolve(null),
    [receipt?.clientId],
  );
  const [picker, setPicker] = useState<"category" | "paidFrom" | null>(null);
  const [viewing, setViewing] = useState(false);

  const categories = useMemo(
    () =>
      (accounts || []).filter((a) =>
        CATEGORY_ACCOUNT_TYPES.includes(a.accountType),
      ),
    [accounts],
  );
  const paidFrom = useMemo(
    () =>
      (accounts || []).filter((a) =>
        PAID_FROM_ACCOUNT_TYPES.includes(a.accountType),
      ),
    [accounts],
  );

  if (!receipt) return <Screen edges={["bottom"]}>{null}</Screen>;

  const sent = receipt.syncStatus === "synced";
  const tag = getReceiptTagOption(receipt.tag);
  const category = receipt.categoryName
    ? `${receipt.categoryName} (new)`
    : accounts?.find((a) => a.serverId === receipt.categoryAccountId)?.name;
  const paid = accounts?.find(
    (a) => a.serverId === receipt.paidFromAccountId,
  )?.name;

  const update = async (values: Parameters<typeof db.patchReceipt>[1]) => {
    await db.patchReceipt(receipt.id, {
      ...values,
      syncStatus: "pending",
      error: null,
    });
    changed();
  };

  const remove = () =>
    Alert.alert(
      "Delete this receipt?",
      "It has not been sent to ProBooks yet.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: async () => {
            await db.deleteReceiptRow(receipt.id);
            deleteReceiptPhoto(receipt.photoUri);
            changed();
            router.back();
          },
        },
      ],
    );

  return (
    <Screen edges={["bottom"]}>
      {receipt.error ? (
        <Banner
          tone={receipt.syncStatus === "needs_info" ? "warning" : "danger"}
          text={receipt.error}
        />
      ) : null}
      {receipt.photoUri ? (
        <Pressable
          onPress={() => setViewing(true)}
          accessibilityRole="button"
          accessibilityLabel="See the whole receipt"
        >
          <ReceiptImage
            uri={receipt.photoUri}
            name={receipt.description}
            style={{
              width: "100%",
              height: 320,
              borderRadius: radius.lg,
              backgroundColor: "#000",
              marginBottom: 16,
              overflow: "hidden",
            }}
          />
        </Pressable>
      ) : null}
      <Card>
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <Text style={{ fontSize: 30, fontWeight: "800", color: colors.text }}>
            {formatMoney(receipt.amount, business.currency)}
          </Text>
          <SyncPill status={receipt.syncStatus} />
        </View>
        <Text style={styles.rowSubtitle}>
          {formatDay(receipt.date)} · {tag?.label}
          {receipt.description ? ` · ${receipt.description}` : ""}
        </Text>
      </Card>

      {sent ? (
        <Card style={{ paddingVertical: 4 }}>
          <Row title="Category" right={category || "-"} />
          <Row title="Paid with" right={paid || "-"} />
          {receipt.reimbursable ? (
            <Row
              title="Bill to"
              right={[client?.name, job?.name].filter(Boolean).join(" · ")}
            />
          ) : null}
        </Card>
      ) : (
        <>
          <SelectField
            label="Category"
            value={category}
            placeholder="Pick a category"
            onPress={() => setPicker("category")}
          />
          <SelectField
            label="Paid with"
            value={paid}
            placeholder="Card or account"
            onPress={() => setPicker("paidFrom")}
          />
          {receipt.reimbursable ? (
            <Text style={[styles.hint, { marginBottom: 16 }]}>
              Bill to {[client?.name, job?.name].filter(Boolean).join(" · ")}
            </Text>
          ) : null}
          <Button title="Delete receipt" kind="danger" onPress={remove} />
        </>
      )}
      {sent ? (
        <Text style={[styles.hint, { textAlign: "center" }]}>
          This receipt is in ProBooks. Change it there.
        </Text>
      ) : null}

      <PickerModal
        visible={picker === "category"}
        title="Category"
        options={categories.map((a) => ({
          value: String(a.serverId),
          label: a.name,
        }))}
        selected={
          receipt.categoryAccountId ? String(receipt.categoryAccountId) : null
        }
        onPick={(v) =>
          update({ categoryAccountId: Number(v), categoryName: null })
        }
        onClose={() => setPicker(null)}
      />
      <PickerModal
        visible={picker === "paidFrom"}
        title="Paid with"
        options={paidFrom.map((a) => ({
          value: String(a.serverId),
          label: a.name,
        }))}
        selected={
          receipt.paidFromAccountId ? String(receipt.paidFromAccountId) : null
        }
        onPick={(v) => update({ paidFromAccountId: Number(v) })}
        onClose={() => setPicker(null)}
      />
      <ReceiptViewer
        uri={receipt.photoUri}
        title={receipt.description || "Receipt"}
        visible={viewing}
        onClose={() => setViewing(false)}
      />
    </Screen>
  );
}
