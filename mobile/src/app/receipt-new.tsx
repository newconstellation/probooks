import React, { useEffect, useMemo, useState } from "react";
import {
  ActionSheetIOS,
  Alert,
  Platform,
  Pressable,
  Text,
  TextInput,
  View,
} from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import * as Haptics from "expo-haptics";
import { colors, radius } from "../components/theme";
import {
  Banner,
  Button,
  DateField,
  Field,
  Icon,
  PickerModal,
  Screen,
  SelectField,
  ToggleRow,
  styles,
} from "../components/ui";
import { useApp, useLoad } from "../lib/AppState";
import * as db from "../lib/db";
import { formatShortDate, todayISO } from "../lib/dates";
import { formatMoney, parseAmount } from "../lib/money";
import { ReceiptImage } from "../components/ReceiptImage";
import { ReceiptViewer } from "../components/ReceiptViewer";
import { findDate, findTotal } from "../lib/receiptText";
import {
  guessTagFromName,
  importReceiptFile,
  isScannerAvailable,
  readReceiptText,
  scanReceipt,
  storeReceiptPhoto,
  takeReceiptPhoto,
} from "../lib/photos";
import {
  CATEGORY_ACCOUNT_TYPES,
  getReceiptTagOption,
  getTagCategory,
  PAID_FROM_ACCOUNT_TYPES,
  RECEIPT_TAG_OPTIONS,
} from "../lib/receiptTags";

type PickerName = "category" | "paidFrom" | "client" | "job" | "invoice" | null;

export default function ReceiptNewScreen() {
  const params = useLocalSearchParams<{ jobId?: string }>();
  const { business, changed, session } = useApp();
  const accounts = useLoad(() => db.listAccounts(business.id), [business.id]);
  const clients = useLoad(() => db.listClients(business.id), [business.id]);
  const jobs = useLoad(() => db.listJobs(business.id), [business.id]);

  const [photo, setPhoto] = useState<string | null>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(todayISO());
  const [tag, setTag] = useState("other");
  const [categoryId, setCategoryId] = useState<number | null>(null);
  const [categoryName, setCategoryName] = useState<string | null>(null);
  const [paidFromId, setPaidFromId] = useState<number | null>(null);
  const [description, setDescription] = useState("");
  const [reimbursable, setReimbursable] = useState(false);
  const [clientId, setClientId] = useState("");
  const [jobId, setJobId] = useState("");
  const [invoiceId, setInvoiceId] = useState("");
  const [picker, setPicker] = useState<PickerName>(null);
  const [viewing, setViewing] = useState(false);
  const [reading, setReading] = useState(false);
  const [readNote, setReadNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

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

  // Start with the last category and card used in this business.
  useEffect(() => {
    db.getJsonSetting<{ categoryId?: number; paidFromId?: number }>(
      `lastUsed.${business.id}`,
    ).then((last) => {
      if (last?.paidFromId) setPaidFromId(last.paidFromId);
      if (last?.categoryId) setCategoryId(last.categoryId);
    });
  }, [business.id]);

  // Opened from a job: bill the receipt back to that job.
  useEffect(() => {
    if (!params.jobId || !jobs) return;
    const job = jobs.find((j) => j.id === params.jobId);
    if (!job) return;
    setReimbursable(true);
    setClientId(job.clientId);
    setJobId(job.id);
  }, [params.jobId, jobs]);

  const client = clients?.find((c) => c.id === clientId);
  const clientJobs = (jobs || []).filter(
    (j) => j.clientId === clientId && j.status === "active",
  );
  const job = jobs?.find((j) => j.id === jobId);
  const allOpenInvoices = useLoad(
    () => db.listOpenInvoices(business.id),
    [business.id],
  );
  // The picked client's invoices come first.
  const openInvoices = useMemo(() => {
    const list = allOpenInvoices || [];
    if (!client?.serverId) return list;
    return [
      ...list.filter((i) => i.clientServerId === client.serverId),
      ...list.filter((i) => i.clientServerId !== client.serverId),
    ];
  }, [allOpenInvoices, client?.serverId]);
  const invoice = openInvoices.find((i) => String(i.serverId) === invoiceId);

  const pickInvoice = (value: string) => {
    setInvoiceId(value);
    if (!value) return;
    const picked = openInvoices.find((i) => String(i.serverId) === value);
    const owner = clients?.find((c) => c.serverId === picked?.clientServerId);
    if (owner && owner.id !== clientId) {
      setClientId(owner.id);
      setJobId("");
    }
  };

  // Reads the total and date off the receipt so they don't need typing.
  const readReceipt = async (uri: string) => {
    setReadNote(null);
    setReading(true);
    try {
      const lines = await readReceiptText(uri);
      if (!lines.length) return;
      const total = findTotal(lines);
      const found = findDate(lines);
      const parts: string[] = [];
      if (total !== null) {
        setAmount(total.toFixed(2));
        parts.push(`total ${formatMoney(total, business.currency)}`);
      }
      if (found) {
        setDate(found);
        parts.push(`date ${formatShortDate(found)}`);
      }
      if (parts.length) {
        setReadNote(
          `Read the ${parts.join(" and ")} from the receipt. Check them.`,
        );
      }
    } finally {
      setReading(false);
    }
  };
  const tagOption = getReceiptTagOption(tag);
  const categoryLabel = categoryName
    ? `${categoryName} (new)`
    : categories.find((a) => a.serverId === categoryId)?.name || null;

  const pickTag = (value: string) => {
    Haptics.selectionAsync();
    setTag(value);
    const match = getTagCategory(value, categories);
    if (match) {
      setCategoryId(match.accountId);
      setCategoryName(match.newName);
    } else if (categoryName) {
      setCategoryName(null);
      setCategoryId(null);
    }
  };

  const importFile = async () => {
    try {
      const file = await importReceiptFile();
      if (!file) return;
      setPhoto(file.uri);
      setFileName(file.name);
      readReceipt(file.uri);
      const guessed = guessTagFromName(file.name);
      if (guessed) pickTag(guessed);
      if (!description.trim()) {
        setDescription(file.name.replace(/\.[a-z0-9]+$/i, "").slice(0, 80));
      }
    } catch (err) {
      Alert.alert(
        "Import",
        err instanceof Error ? err.message : "The file could not be opened.",
      );
    }
  };

  const addPhoto = async (source: "scan" | "camera" | "library") => {
    setFileName(null);
    try {
      const uri =
        source === "scan"
          ? await scanReceipt()
          : await takeReceiptPhoto(source);
      if (uri) {
        setPhoto(uri);
        readReceipt(uri);
      }
    } catch (err) {
      Alert.alert(
        "Camera",
        err instanceof Error ? err.message : "The camera is not available.",
      );
    }
  };

  const choosePhoto = () => {
    if (isScannerAvailable()) {
      addPhoto("scan");
    } else if (Platform.OS === "ios") {
      ActionSheetIOS.showActionSheetWithOptions(
        {
          options: [
            "Take photo",
            "Choose from library",
            "Import a file (PDF)",
            "Cancel",
          ],
          cancelButtonIndex: 3,
        },
        (i) => {
          if (i === 0) addPhoto("camera");
          if (i === 1) addPhoto("library");
          if (i === 2) importFile();
        },
      );
    } else {
      addPhoto("camera");
    }
  };

  const save = async () => {
    const value = parseAmount(amount);
    if (!photo) return setError("Take a photo of the receipt first.");
    if (value === null) return setError("Enter the receipt total.");
    if (reimbursable && !clientId)
      return setError("Pick the invoice, or the client who will pay you back.");
    setSaving(true);
    try {
      const id = db.newId();
      const photoUri = await storeReceiptPhoto(photo, id);
      const needsInfo = !paidFromId || (!categoryId && !categoryName);
      await db.saveReceipt({
        id,
        businessId: business.id,
        photoUri,
        amount: value,
        date,
        description: description.trim() || null,
        tag,
        categoryAccountId: categoryId,
        categoryName,
        paidFromAccountId: paidFromId,
        reimbursable: reimbursable ? 1 : 0,
        clientId: reimbursable ? clientId : null,
        jobId: reimbursable && jobId ? jobId : null,
        invoiceServerId: reimbursable && invoiceId ? Number(invoiceId) : null,
        attachmentKey: null,
        serverId: null,
        syncStatus: needsInfo && session ? "needs_info" : "pending",
        error:
          needsInfo && session
            ? "Pick a category and what you paid with."
            : null,
        createdAt: db.nowISO(),
      });
      await db.setJsonSetting(`lastUsed.${business.id}`, {
        categoryId: categoryId ?? undefined,
        paidFromId: paidFromId ?? undefined,
      });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      changed();
      router.back();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "The receipt was not saved.",
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <Screen edges={["bottom"]}>
      {error ? <Banner tone="danger" text={error} /> : null}

      <Pressable
        onPress={photo ? () => setViewing(true) : choosePhoto}
        style={{
          height: photo ? 260 : 170,
          borderRadius: radius.lg,
          backgroundColor: photo ? "#000" : colors.primarySoft,
          borderWidth: photo ? 0 : 2,
          borderStyle: "dashed",
          borderColor: colors.primarySoftBorder,
          alignItems: "center",
          justifyContent: "center",
          overflow: "hidden",
          marginBottom: 16,
        }}
        accessibilityRole="button"
        accessibilityLabel={
          photo ? "See the whole receipt" : "Scan the receipt"
        }
      >
        {photo ? (
          <>
            <ReceiptImage
              uri={photo}
              name={fileName}
              style={{ width: "100%", height: "100%" }}
            />
            <View
              style={{
                position: "absolute",
                right: 10,
                bottom: 10,
                flexDirection: "row",
                alignItems: "center",
                gap: 4,
                backgroundColor: "rgba(0,0,0,0.6)",
                borderRadius: 999,
                paddingHorizontal: 10,
                paddingVertical: 5,
              }}
            >
              <Icon name="expand" size={14} color="#fff" />
              <Text style={{ color: "#fff", fontWeight: "600", fontSize: 13 }}>
                Tap to read
              </Text>
            </View>
          </>
        ) : (
          <>
            <Icon name="scan" size={40} color={colors.primary} />
            <Text
              style={{
                color: colors.primary,
                fontWeight: "700",
                fontSize: 17,
                marginTop: 8,
              }}
            >
              Scan the receipt
            </Text>
          </>
        )}
      </Pressable>
      <View
        style={{
          flexDirection: "row",
          justifyContent: "center",
          gap: 24,
          marginTop: -6,
          marginBottom: 16,
        }}
      >
        {isScannerAvailable() && photo ? (
          <Pressable onPress={() => addPhoto("scan")} hitSlop={8}>
            <Text style={{ color: colors.primary, fontWeight: "600" }}>
              Scan again
            </Text>
          </Pressable>
        ) : (
          <Pressable onPress={() => addPhoto("camera")} hitSlop={8}>
            <Text style={{ color: colors.primary, fontWeight: "600" }}>
              {isScannerAvailable() ? "Plain photo" : "Take photo"}
            </Text>
          </Pressable>
        )}
        <Pressable onPress={() => addPhoto("library")} hitSlop={8}>
          <Text style={{ color: colors.primary, fontWeight: "600" }}>
            Photo library
          </Text>
        </Pressable>
        <Pressable onPress={importFile} hitSlop={8}>
          <Text style={{ color: colors.primary, fontWeight: "600" }}>
            Import file
          </Text>
        </Pressable>
      </View>
      {reading ? (
        <Banner tone="primary" text="Reading the receipt…" />
      ) : readNote ? (
        <Banner tone="primary" text={readNote} />
      ) : null}

      <Text style={styles.label}>Total</Text>
      <TextInput
        value={amount}
        onChangeText={setAmount}
        keyboardType="decimal-pad"
        placeholder="$0.00"
        placeholderTextColor={colors.faint}
        style={[
          styles.input,
          { fontSize: 32, fontWeight: "800", marginBottom: 16 },
        ]}
      />
      <DateField label="Date" value={date} onChange={setDate} />

      <Text style={styles.label}>What was it for?</Text>
      <View
        style={{
          flexDirection: "row",
          flexWrap: "wrap",
          gap: 8,
          marginBottom: 6,
        }}
      >
        {RECEIPT_TAG_OPTIONS.map((o) => {
          const active = o.value === tag;
          return (
            <Pressable
              key={o.value}
              onPress={() => pickTag(o.value)}
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 6,
                paddingHorizontal: 12,
                paddingVertical: 9,
                borderRadius: 999,
                backgroundColor: active ? colors.primary : colors.card,
                borderWidth: 1,
                borderColor: active ? colors.primary : colors.border,
              }}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
            >
              <Icon
                name={o.icon}
                size={16}
                color={active ? colors.onPrimary : colors.primary}
              />
              <Text
                style={{
                  fontWeight: "600",
                  color: active ? colors.onPrimary : colors.text,
                }}
              >
                {o.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
      <Text style={[styles.hint, { marginBottom: 16 }]}>
        {tagOption?.taxTreatment === "meals_50"
          ? "Business meals usually count at 50% for taxes."
          : tagOption?.taxTreatment === "personal"
            ? "Not deductible. Paid with business money for something personal."
            : "Counts as a normal business expense."}
      </Text>

      <SelectField
        label="Category"
        value={categoryLabel}
        placeholder={
          categories.length ? "Pick a category" : "Picked after you sign in"
        }
        onPress={() => setPicker("category")}
      />
      <SelectField
        label="Paid with"
        value={paidFrom.find((a) => a.serverId === paidFromId)?.name}
        placeholder={
          paidFrom.length ? "Card or account" : "Picked after you sign in"
        }
        onPress={() => setPicker("paidFrom")}
      />
      <Field
        label="Note"
        value={description}
        onChangeText={setDescription}
        placeholder="Vendor or what it was"
      />

      <ToggleRow
        label="Bill back on an invoice"
        hint="Reimbursable: the client pays you back."
        value={reimbursable}
        onChange={(v) => {
          setReimbursable(v);
          if (!v) {
            setClientId("");
            setJobId("");
            setInvoiceId("");
          }
        }}
      />
      {reimbursable ? (
        <>
          <SelectField
            label="Invoice"
            value={
              invoice
                ? `${invoice.invoiceNo || "Invoice"} · ${invoice.clientName || client?.name || ""}`
                : null
            }
            placeholder={
              openInvoices.length ? "Pick an invoice" : "No open invoices"
            }
            hint="The receipt goes on the invoice as a line with the picture attached."
            onPress={() => setPicker("invoice")}
          />
          {invoice ? (
            <Text style={[styles.hint, { marginTop: -8, marginBottom: 12 }]}>
              {`Client: ${client?.name || invoice.clientName || ""}`}
            </Text>
          ) : (
            <SelectField
              label="Not on an invoice yet? Pick the client"
              value={client?.name}
              placeholder="Pick a client to bill later"
              onPress={() => setPicker("client")}
            />
          )}
          {clientId ? (
            <SelectField
              label="Job (optional)"
              value={job?.name}
              placeholder={clientJobs.length ? "Pick a job" : "No active jobs"}
              onPress={() => setPicker("job")}
            />
          ) : null}
        </>
      ) : null}

      <Button
        title="Save receipt"
        icon="checkmark"
        onPress={save}
        loading={saving}
      />

      <PickerModal
        visible={picker === "category"}
        title="Category"
        options={categories.map((a) => ({
          value: String(a.serverId),
          label: a.name,
        }))}
        selected={categoryId ? String(categoryId) : null}
        onPick={(v) => {
          setCategoryId(Number(v));
          setCategoryName(null);
        }}
        onClose={() => setPicker(null)}
      />
      <PickerModal
        visible={picker === "paidFrom"}
        title="Paid with"
        options={paidFrom.map((a) => ({
          value: String(a.serverId),
          label: a.name,
        }))}
        selected={paidFromId ? String(paidFromId) : null}
        onPick={(v) => setPaidFromId(Number(v))}
        onClose={() => setPicker(null)}
      />
      <PickerModal
        visible={picker === "client"}
        title="Client"
        options={(clients || []).map((c) => ({ value: c.id, label: c.name }))}
        selected={clientId}
        onPick={(v) => {
          setClientId(v);
          setJobId("");
          setInvoiceId("");
        }}
        onClose={() => setPicker(null)}
      />
      <PickerModal
        visible={picker === "job"}
        title="Job"
        options={[
          { value: "", label: "No job" },
          ...clientJobs.map((j) => ({ value: j.id, label: j.name })),
        ]}
        selected={jobId}
        onPick={setJobId}
        onClose={() => setPicker(null)}
      />
      <PickerModal
        visible={picker === "invoice"}
        title="Bill to invoice"
        options={[
          { value: "", label: "Not on an invoice yet" },
          ...openInvoices.map((i) => ({
            value: String(i.serverId),
            label: `${i.invoiceNo || "Invoice"} · ${i.clientName || "No client"}`,
            sublabel: `${formatShortDate(i.invoiceDate)} · ${formatMoney(i.total, business.currency)}${i.isDelivered ? " · sent" : ""}`,
          })),
        ]}
        selected={invoiceId}
        onPick={pickInvoice}
        onClose={() => setPicker(null)}
      />
      <ReceiptViewer
        uri={photo}
        title={fileName || description || "Receipt"}
        visible={viewing}
        onClose={() => setViewing(false)}
      />
    </Screen>
  );
}
