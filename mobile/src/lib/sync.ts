import {
  ApiError,
  OfflineError,
  ProBooksApi,
  type ServerInvoice,
  type ServerLaborEntry,
} from "./api";
import { planBilling } from "./billing";
import * as db from "./db";
import { getReceiptTagOption } from "./receiptTags";
import type { Business, Invoice, Job, SyncStatus } from "./types";

/**
 * Sends what was saved on the phone to ProBooks, then brings the server's
 * clients, jobs, hours, accounts and invoices back down. Each record carries
 * the phone's own id (clientRef), so a send that is retried after a dropped
 * connection never makes a duplicate.
 */

export interface SyncResult {
  sent: number;
  problems: number;
}

const RETRY: SyncStatus[] = [
  "pending",
  "dirty",
  "error",
  "needs_info",
  "deleting",
];

/** Errors that stop the whole sync: no connection, or the sign-in expired. */
function isFatal(err: unknown) {
  return (
    err instanceof OfflineError ||
    (err instanceof ApiError && (err.status === 401 || err.status >= 500))
  );
}

function messageOf(err: unknown) {
  return err instanceof Error ? err.message : "Something went wrong.";
}

const num = (value: unknown) =>
  value === null || value === undefined ? 0 : Number(value);

export async function syncBusiness(
  api: ProBooksApi,
  business: Business,
): Promise<SyncResult> {
  const result: SyncResult = { sent: 0, problems: 0 };
  const businessId = business.id;

  // Reference data first, so new receipts can find their accounts.
  await pullAccounts(api, businessId);
  await pushClients(api, business, result);
  await pushJobs(api, businessId, result);
  await pushTimeEntries(api, businessId, result);
  await pushReceipts(api, businessId, result);
  await pushBilling(api, businessId, result);
  await pushBillRequests(api, businessId, result);

  await pullClientsAndJobs(api, businessId);
  await pullTimeEntries(api, businessId);
  await pullInvoices(api, businessId);

  await db.saveBusiness({ ...business, syncedAt: db.nowISO() });
  return result;
}

/** Runs one record's send; marks it with the server's answer when refused. */
async function attempt(
  result: SyncResult,
  task: () => Promise<void>,
  onError: (message: string) => Promise<void>,
) {
  try {
    await task();
    result.sent += 1;
  } catch (err) {
    if (isFatal(err)) throw err;
    result.problems += 1;
    await onError(messageOf(err));
  }
}

// ---- Push ----

async function pushClients(
  api: ProBooksApi,
  business: Business,
  result: SyncResult,
) {
  const clients = await db.listClients(business.id);
  for (const client of clients) {
    if (client.serverId || !RETRY.includes(client.syncStatus)) continue;
    await attempt(
      result,
      async () => {
        const created = await api.createCustomer(
          client.name,
          business.currency || "USD",
        );
        await db.patchClient(client.id, {
          serverId: created.id,
          syncStatus: "synced",
          error: null,
        });
      },
      (error) => db.patchClient(client.id, { syncStatus: "error", error }),
    );
  }
}

function jobBody(job: Job, clientServerId: number) {
  return {
    name: job.name,
    clientId: clientServerId,
    status: job.status,
    hourlyRate: job.hourlyRate,
    dayRate: job.dayRate,
    overtimeBillable: !!job.overtimeBillable,
    overtimeRate: job.overtimeBillable ? job.overtimeRate : null,
    weekRate: job.weekRate ?? null,
    perDiemRate: job.perDiemRate ?? null,
    doubleTimeRate: job.overtimeBillable ? (job.doubleTimeRate ?? null) : null,
    notes: job.notes,
  };
}

async function pushJobs(
  api: ProBooksApi,
  businessId: string,
  result: SyncResult,
) {
  const jobs = await db.listJobs(businessId);
  for (const listed of jobs) {
    if (!RETRY.includes(listed.syncStatus)) continue;
    const job = await db.getJob(listed.id);
    if (!job?.clientServerId) continue; // Its client is not on the server yet.
    await attempt(
      result,
      async () => {
        const body = jobBody(job, job.clientServerId!);
        const saved = job.serverId
          ? await api.editJob(job.serverId, body)
          : await api.createJob(body);
        await db.patchJob(job.id, {
          serverId: saved.id,
          syncStatus: "synced",
          error: null,
        });
      },
      (error) => db.patchJob(job.id, { syncStatus: "error", error }),
    );
  }
}

async function pushTimeEntries(
  api: ProBooksApi,
  businessId: string,
  result: SyncResult,
) {
  const rows = await db.listUnsentTimeEntries(businessId);
  for (const entry of rows) {
    const job = await db.getJob(entry.jobId);
    if (!job?.serverId) continue; // The job is not on the server yet.

    if (entry.syncStatus === "deleting") {
      await attempt(
        result,
        async () => {
          try {
            await api.deleteLaborEntry(entry.serverId!);
          } catch (err) {
            if (!(err instanceof ApiError && err.status === 404)) throw err;
          }
          await db.removeTimeEntryRow(entry.id);
        },
        (error) => db.patchTimeEntry(entry.id, { syncStatus: "error", error }),
      );
      continue;
    }
    const body = {
      date: entry.date,
      entryType: entry.entryType,
      quantity: entry.quantity,
      overtimeHours: entry.entryType === "hours" ? entry.overtimeHours : 0,
      ...(entry.rate !== null ? { rate: entry.rate } : {}),
      ...(entry.overtimeRate !== null
        ? { overtimeRate: entry.overtimeRate }
        : {}),
      doubleTimeHours:
        entry.entryType === "hours" ? entry.doubleTimeHours || 0 : 0,
      ...(entry.doubleTimeRate !== null && entry.doubleTimeRate !== undefined
        ? { doubleTimeRate: entry.doubleTimeRate }
        : {}),
      perDiemDays: entry.perDiemDays || 0,
      ...(entry.perDiemRate !== null && entry.perDiemRate !== undefined
        ? { perDiemRate: entry.perDiemRate }
        : {}),
      description: entry.description,
    };
    await attempt(
      result,
      async () => {
        const saved = entry.serverId
          ? await api.editLaborEntry(entry.serverId, body)
          : await api.createLaborEntry(job.serverId!, {
              ...body,
              clientRef: entry.id,
            });
        await db.patchTimeEntry(entry.id, {
          serverId: saved.id,
          invoiceServerId: saved.invoiceId ?? null,
          syncStatus: "synced",
          error: null,
        });
      },
      (error) => db.patchTimeEntry(entry.id, { syncStatus: "error", error }),
    );
  }
}

async function pushReceipts(
  api: ProBooksApi,
  businessId: string,
  result: SyncResult,
) {
  const receipts = await db.listReceipts(businessId);
  const accounts = await db.listAccounts(businessId);

  for (const receipt of receipts) {
    if (receipt.serverId || !RETRY.includes(receipt.syncStatus)) continue;

    const missing = !receipt.paidFromAccountId
      ? "Pick what you paid with."
      : !receipt.categoryAccountId && !receipt.categoryName
        ? "Pick a category."
        : null;
    if (missing) {
      await db.patchReceipt(receipt.id, {
        syncStatus: "needs_info",
        error: missing,
      });
      continue;
    }
    const client = receipt.clientId
      ? await db.getClient(receipt.clientId)
      : null;
    const job = receipt.jobId ? await db.getJob(receipt.jobId) : null;
    if (receipt.reimbursable && (!client?.serverId || (job && !job.serverId))) {
      continue; // The client or job is not on the server yet.
    }
    await attempt(
      result,
      async () => {
        let key = receipt.attachmentKey;
        if (!key && receipt.photoUri) {
          key = await api.uploadAttachment(receipt.photoUri);
          await db.patchReceipt(receipt.id, { attachmentKey: key });
        }
        let categoryId = receipt.categoryAccountId;
        if (!categoryId && receipt.categoryName) {
          const name = receipt.categoryName;
          const found = accounts.find(
            (a) => a.name.toLowerCase() === name.toLowerCase(),
          );
          if (found) {
            categoryId = found.serverId;
          } else {
            const created = await api.createAccount(name, "expense");
            categoryId = created.id;
            accounts.push({
              businessId,
              serverId: created.id,
              name,
              accountType: "expense",
            });
          }
          await db.patchReceipt(receipt.id, { categoryAccountId: categoryId });
        }
        const description = receipt.description?.trim() || "Receipt";
        const tag = getReceiptTagOption(receipt.tag);
        const created = await api.createExpense({
          clientRef: receipt.id,
          paymentDate: receipt.date,
          paymentAccountId: receipt.paidFromAccountId,
          description,
          referenceNo: "",
          publish: true,
          receiptTag: receipt.tag,
          taxTreatment: tag?.taxTreatment || "deductible",
          reimbursable: !!receipt.reimbursable,
          ...(receipt.reimbursable && client?.serverId
            ? {
                reimburseCustomerId: client.serverId,
                ...(job?.serverId ? { projectId: job.serverId } : {}),
                ...(receipt.invoiceServerId
                  ? { reimburseInvoiceId: receipt.invoiceServerId }
                  : {}),
              }
            : {}),
          categories: [
            {
              index: 1,
              expenseAccountId: categoryId,
              amount: receipt.amount,
              description,
            },
          ],
          attachments: key ? [{ key }] : [],
        });
        await db.patchReceipt(receipt.id, {
          serverId: created.id,
          syncStatus: "synced",
          error: null,
        });
      },
      (error) => db.patchReceipt(receipt.id, { syncStatus: "error", error }),
    );
  }
}

/** Hours marked "bill on an invoice": put them on it. */
async function pushBilling(
  api: ProBooksApi,
  businessId: string,
  result: SyncResult,
) {
  const rows = await db.listEntriesToBill(businessId);
  for (const group of planBilling(rows)) {
    await attempt(
      result,
      async () => {
        let invoiceId: number | null = null;
        try {
          const billed = await api.invoiceJob(group.jobServerId, {
            ...(group.invoiceId ? { invoiceId: group.invoiceId } : {}),
            laborEntryIds: group.laborEntryIds,
          });
          invoiceId = billed.invoiceId;
        } catch (err) {
          // Already billed (an earlier answer was lost): the pull below
          // brings the invoice number down.
          if (
            !(err instanceof ApiError && err.type === "JOB_NOTHING_TO_INVOICE")
          ) {
            throw err;
          }
        }
        for (const id of group.entryIds) {
          await db.patchTimeEntry(id, {
            invoiceServerId: invoiceId,
            error: null,
          });
        }
      },
      async (error) => {
        for (const id of group.entryIds) {
          await db.patchTimeEntry(id, { error: `Not billed: ${error}` });
        }
      },
    );
  }
}

/** "Bill this job" requests, once everything on the job has been sent. */
async function pushBillRequests(
  api: ProBooksApi,
  businessId: string,
  result: SyncResult,
) {
  const requests = await db.listBillRequests(businessId);
  for (const request of requests) {
    if (!RETRY.includes(request.syncStatus)) continue;
    const job = await db.getJob(request.jobId);
    if (!job?.serverId) continue;
    if ((await db.countUnsentForJob(job.id)) > 0) continue;
    await attempt(
      result,
      async () => {
        const billed = await api.invoiceJob(job.serverId!, {
          ...(request.invoiceServerId
            ? { invoiceId: request.invoiceServerId }
            : {}),
        });
        await db.patchBillRequest(request.id, {
          syncStatus: "synced",
          resultInvoiceId: billed.invoiceId,
          error: null,
        });
      },
      (error) =>
        db.patchBillRequest(request.id, { syncStatus: "error", error }),
    );
  }
}

// ---- Pull ----

async function pullAccounts(api: ProBooksApi, businessId: string) {
  const accounts = await api.accounts();
  await db.replaceAccounts(
    businessId,
    accounts
      .filter((a) => a.active !== false && a.active !== 0)
      .map((a) => ({
        businessId,
        serverId: a.id,
        name: a.name,
        accountType: a.accountType,
      })),
  );
}

async function pullClientsAndJobs(api: ProBooksApi, businessId: string) {
  const [customers, jobs] = await Promise.all([api.customers(), api.jobs()]);

  const clientIdByServerId = new Map<number, string>();
  for (const customer of customers) {
    const local = await db.getClientByServerId(businessId, customer.id);
    if (local) {
      if (
        local.syncStatus === "synced" &&
        local.name !== customer.displayName
      ) {
        await db.patchClient(local.id, { name: customer.displayName });
      }
      clientIdByServerId.set(customer.id, local.id);
    } else if (customer.active !== false && customer.active !== 0) {
      const id = db.newId();
      await db.saveClient({
        id,
        businessId,
        serverId: customer.id,
        name: customer.displayName,
        syncStatus: "synced",
        error: null,
      });
      clientIdByServerId.set(customer.id, id);
    }
  }

  const serverJobIds = new Set<number>();
  for (const job of jobs) {
    serverJobIds.add(job.id);
    const clientId = clientIdByServerId.get(job.clientId);
    if (!clientId) continue;
    const local = await db.getJobByServerId(businessId, job.id);
    if (local && local.syncStatus !== "synced") continue; // Phone edits win until sent.
    await db.saveJob({
      id: local?.id || db.newId(),
      businessId,
      serverId: job.id,
      clientId,
      name: job.name,
      status: job.status || "active",
      hourlyRate: job.hourlyRate,
      dayRate: job.dayRate,
      overtimeBillable: job.overtimeBillable ? 1 : 0,
      overtimeRate: job.overtimeRate,
      weekRate: job.weekRate ?? null,
      perDiemRate: job.perDiemRate ?? null,
      doubleTimeRate: job.doubleTimeRate ?? null,
      notes: job.notes ?? null,
      syncStatus: "synced",
      error: null,
    });
  }
  // Jobs deleted on the web.
  for (const local of await db.listJobs(businessId)) {
    if (
      local.serverId &&
      local.syncStatus === "synced" &&
      !serverJobIds.has(local.serverId)
    ) {
      await db.deleteJobIfUnused(local.id);
    }
  }
}

function entryFromServer(entry: ServerLaborEntry) {
  return {
    date: String(entry.date).slice(0, 10),
    entryType: entry.entryType,
    quantity: num(entry.quantity),
    overtimeHours: num(entry.overtimeHours),
    rate: num(entry.rate),
    overtimeRate: num(entry.overtimeRate),
    doubleTimeHours: num(entry.doubleTimeHours),
    doubleTimeRate: num(entry.doubleTimeRate),
    perDiemDays: num(entry.perDiemDays),
    perDiemRate: num(entry.perDiemRate),
    description: entry.description ?? null,
    invoiceServerId: entry.invoiceId ?? null,
  };
}

async function pullTimeEntries(api: ProBooksApi, businessId: string) {
  const jobs = await db.listJobs(businessId);
  for (const job of jobs) {
    if (!job.serverId || job.status !== "active") continue;
    const serverEntries = await api.laborEntries(job.serverId);
    const locals = await db.listJobTimeEntriesAll(job.id);
    const byServerId = new Map(
      locals.filter((l) => l.serverId).map((l) => [l.serverId!, l]),
    );
    const byId = new Map(locals.map((l) => [l.id, l]));
    const seen = new Set<number>();

    for (const entry of serverEntries) {
      seen.add(entry.id);
      const local =
        byServerId.get(entry.id) ||
        (entry.clientRef ? byId.get(entry.clientRef) : undefined);
      if (local) {
        if (local.syncStatus === "synced" || !local.serverId) {
          await db.patchTimeEntry(local.id, {
            ...entryFromServer(entry),
            serverId: entry.id,
            syncStatus:
              local.syncStatus === "synced" ? "synced" : local.syncStatus,
          });
        }
        continue;
      }
      const now = db.nowISO();
      await db.saveTimeEntry({
        id: db.newId(),
        businessId,
        jobId: job.id,
        ...entryFromServer(entry),
        billTo: "",
        startTime: null,
        endTime: null,
        serverId: entry.id,
        syncStatus: "synced",
        error: null,
        createdAt: now,
        updatedAt: now,
      });
    }
    // Entries deleted on the web.
    for (const local of locals) {
      if (
        local.serverId &&
        local.syncStatus === "synced" &&
        !seen.has(local.serverId)
      ) {
        await db.removeTimeEntryRow(local.id);
      }
    }
  }
}

export function invoiceFromServer(
  businessId: string,
  inv: ServerInvoice,
): Invoice {
  const lines = (inv.entries || []).map((e) => ({
    description: e.description || e.item?.name || "",
    quantity: num(e.quantity),
    rate: num(e.rate),
    amount: num(e.amount ?? e.total ?? num(e.quantity) * num(e.rate)),
  }));
  return {
    businessId,
    serverId: inv.id,
    invoiceNo: inv.invoiceNo ?? null,
    clientServerId: inv.customerId ?? null,
    clientName: inv.customer?.displayName ?? null,
    invoiceDate: inv.invoiceDate ? String(inv.invoiceDate).slice(0, 10) : null,
    dueDate: inv.dueDate ? String(inv.dueDate).slice(0, 10) : null,
    total: num(inv.total ?? inv.totalAmount),
    dueAmount: num(inv.dueAmount),
    isDelivered: inv.isDelivered ? 1 : 0,
    isFullyPaid: inv.isFullyPaid ? 1 : 0,
    isWrittenOff: inv.isWrittenoff ? 1 : 0,
    linesJson: inv.entries ? JSON.stringify(lines) : null,
  };
}

async function pullInvoices(api: ProBooksApi, businessId: string) {
  const invoices = await api.invoices();
  await db.replaceInvoices(
    businessId,
    invoices.map((inv) => invoiceFromServer(businessId, inv)),
  );
}
