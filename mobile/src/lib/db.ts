import * as SQLite from "expo-sqlite";
import { randomUUID } from "expo-crypto";
import type {
  Account,
  BillRequest,
  Business,
  Client,
  Invoice,
  Job,
  Receipt,
  SyncStatus,
  TimeEntry,
} from "./types";

/**
 * Everything ProBooks mobile knows lives in one SQLite file on the phone, so
 * the app works the same with or without a connection.
 */

const MIGRATIONS: string[] = [
  `
  CREATE TABLE IF NOT EXISTS kv (key TEXT PRIMARY KEY NOT NULL, value TEXT);
  CREATE TABLE IF NOT EXISTS businesses (
    id TEXT PRIMARY KEY NOT NULL,
    name TEXT NOT NULL,
    currency TEXT NOT NULL DEFAULT 'USD',
    syncedAt TEXT
  );
  CREATE TABLE IF NOT EXISTS accounts (
    businessId TEXT NOT NULL,
    serverId INTEGER NOT NULL,
    name TEXT NOT NULL,
    accountType TEXT NOT NULL,
    PRIMARY KEY (businessId, serverId)
  );
  CREATE TABLE IF NOT EXISTS clients (
    id TEXT PRIMARY KEY NOT NULL,
    businessId TEXT NOT NULL,
    serverId INTEGER,
    name TEXT NOT NULL,
    syncStatus TEXT NOT NULL,
    error TEXT
  );
  CREATE INDEX IF NOT EXISTS clients_business ON clients (businessId, serverId);
  CREATE TABLE IF NOT EXISTS jobs (
    id TEXT PRIMARY KEY NOT NULL,
    businessId TEXT NOT NULL,
    serverId INTEGER,
    clientId TEXT NOT NULL,
    name TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'active',
    hourlyRate REAL,
    dayRate REAL,
    overtimeBillable INTEGER NOT NULL DEFAULT 0,
    overtimeRate REAL,
    notes TEXT,
    syncStatus TEXT NOT NULL,
    error TEXT
  );
  CREATE INDEX IF NOT EXISTS jobs_business ON jobs (businessId, serverId);
  CREATE TABLE IF NOT EXISTS time_entries (
    id TEXT PRIMARY KEY NOT NULL,
    businessId TEXT NOT NULL,
    jobId TEXT NOT NULL,
    date TEXT NOT NULL,
    entryType TEXT NOT NULL,
    quantity REAL NOT NULL,
    overtimeHours REAL NOT NULL DEFAULT 0,
    rate REAL,
    overtimeRate REAL,
    description TEXT,
    billTo TEXT NOT NULL DEFAULT '',
    serverId INTEGER,
    invoiceServerId INTEGER,
    syncStatus TEXT NOT NULL,
    error TEXT,
    createdAt TEXT NOT NULL,
    updatedAt TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS time_entries_job ON time_entries (jobId, date);
  CREATE TABLE IF NOT EXISTS receipts (
    id TEXT PRIMARY KEY NOT NULL,
    businessId TEXT NOT NULL,
    photoUri TEXT,
    amount REAL NOT NULL,
    date TEXT NOT NULL,
    description TEXT,
    tag TEXT NOT NULL,
    categoryAccountId INTEGER,
    categoryName TEXT,
    paidFromAccountId INTEGER,
    reimbursable INTEGER NOT NULL DEFAULT 0,
    clientId TEXT,
    jobId TEXT,
    invoiceServerId INTEGER,
    attachmentKey TEXT,
    serverId INTEGER,
    syncStatus TEXT NOT NULL,
    error TEXT,
    createdAt TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS invoices (
    businessId TEXT NOT NULL,
    serverId INTEGER NOT NULL,
    invoiceNo TEXT,
    clientServerId INTEGER,
    clientName TEXT,
    invoiceDate TEXT,
    dueDate TEXT,
    total REAL NOT NULL DEFAULT 0,
    dueAmount REAL NOT NULL DEFAULT 0,
    isDelivered INTEGER NOT NULL DEFAULT 0,
    isFullyPaid INTEGER NOT NULL DEFAULT 0,
    isWrittenOff INTEGER NOT NULL DEFAULT 0,
    linesJson TEXT,
    PRIMARY KEY (businessId, serverId)
  );
  CREATE TABLE IF NOT EXISTS bill_requests (
    id TEXT PRIMARY KEY NOT NULL,
    businessId TEXT NOT NULL,
    jobId TEXT NOT NULL,
    invoiceServerId INTEGER,
    syncStatus TEXT NOT NULL,
    error TEXT,
    resultInvoiceId INTEGER,
    createdAt TEXT NOT NULL
  );
  `,
  `
  ALTER TABLE jobs ADD COLUMN weekRate REAL;
  ALTER TABLE jobs ADD COLUMN perDiemRate REAL;
  ALTER TABLE jobs ADD COLUMN doubleTimeRate REAL;
  ALTER TABLE time_entries ADD COLUMN doubleTimeHours REAL NOT NULL DEFAULT 0;
  ALTER TABLE time_entries ADD COLUMN doubleTimeRate REAL;
  ALTER TABLE time_entries ADD COLUMN perDiemDays REAL NOT NULL DEFAULT 0;
  ALTER TABLE time_entries ADD COLUMN perDiemRate REAL;
  ALTER TABLE time_entries ADD COLUMN startTime TEXT;
  ALTER TABLE time_entries ADD COLUMN endTime TEXT;
  `,
];

let dbPromise: Promise<SQLite.SQLiteDatabase> | null = null;

export function getDb(): Promise<SQLite.SQLiteDatabase> {
  if (!dbPromise) {
    dbPromise = (async () => {
      const db = await SQLite.openDatabaseAsync("probooks-mobile.db");
      await db.execAsync("PRAGMA journal_mode = WAL;");
      const row = await db.getFirstAsync<{ user_version: number }>(
        "PRAGMA user_version",
      );
      const version = row?.user_version ?? 0;
      for (let i = version; i < MIGRATIONS.length; i++) {
        await db.execAsync(MIGRATIONS[i]);
        await db.execAsync(`PRAGMA user_version = ${i + 1}`);
      }
      return db;
    })();
  }
  return dbPromise;
}

export const newId = () => randomUUID();
export const nowISO = () => new Date().toISOString();

type Params = SQLite.SQLiteBindValue[];

async function all<T>(sql: string, params: Params = []): Promise<T[]> {
  return (await getDb()).getAllAsync<T>(sql, params);
}
async function first<T>(sql: string, params: Params = []): Promise<T | null> {
  return (await getDb()).getFirstAsync<T>(sql, params);
}
async function run(sql: string, params: Params = []) {
  return (await getDb()).runAsync(sql, params);
}

/** Inserts or replaces a row from an object whose keys are column names. */
async function upsert(table: string, row: object) {
  const entries = Object.entries(row).filter(([, v]) => v !== undefined);
  const cols = entries.map(([k]) => k).join(", ");
  const marks = entries.map(() => "?").join(", ");
  await run(
    `INSERT OR REPLACE INTO ${table} (${cols}) VALUES (${marks})`,
    entries.map(([, v]) => v as SQLite.SQLiteBindValue),
  );
}

async function patch(table: string, id: string, values: object) {
  const entries = Object.entries(values).filter(([, v]) => v !== undefined);
  if (entries.length === 0) return;
  await run(
    `UPDATE ${table} SET ${entries.map(([k]) => `${k} = ?`).join(", ")} WHERE id = ?`,
    [...entries.map(([, v]) => v as SQLite.SQLiteBindValue), id],
  );
}

// ---- Settings (key/value) ----

export async function getSetting(key: string): Promise<string | null> {
  const row = await first<{ value: string | null }>(
    "SELECT value FROM kv WHERE key = ?",
    [key],
  );
  return row?.value ?? null;
}

export async function setSetting(key: string, value: string | null) {
  if (value === null) {
    await run("DELETE FROM kv WHERE key = ?", [key]);
  } else {
    await upsert("kv", { key, value });
  }
}

export async function getJsonSetting<T>(key: string): Promise<T | null> {
  const raw = await getSetting(key);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export async function setJsonSetting(key: string, value: unknown) {
  await setSetting(key, value === null ? null : JSON.stringify(value));
}

// ---- Businesses and accounts ----

export const listBusinesses = () =>
  all<Business>("SELECT * FROM businesses ORDER BY name");

export const getBusiness = (id: string) =>
  first<Business>("SELECT * FROM businesses WHERE id = ?", [id]);

export async function saveBusiness(business: Business) {
  await upsert("businesses", business);
}

export async function replaceAccounts(businessId: string, accounts: Account[]) {
  const db = await getDb();
  await db.withTransactionAsync(async () => {
    const txn = db;
    await txn.runAsync("DELETE FROM accounts WHERE businessId = ?", [
      businessId,
    ]);
    for (const a of accounts) {
      await txn.runAsync(
        "INSERT OR REPLACE INTO accounts (businessId, serverId, name, accountType) VALUES (?, ?, ?, ?)",
        [businessId, a.serverId, a.name, a.accountType],
      );
    }
  });
}

export const listAccounts = (businessId: string) =>
  all<Account>("SELECT * FROM accounts WHERE businessId = ? ORDER BY name", [
    businessId,
  ]);

// ---- Clients ----

export const listClients = (businessId: string) =>
  all<Client>(
    "SELECT * FROM clients WHERE businessId = ? ORDER BY name COLLATE NOCASE",
    [businessId],
  );

export const getClient = (id: string) =>
  first<Client>("SELECT * FROM clients WHERE id = ?", [id]);

export const getClientByServerId = (businessId: string, serverId: number) =>
  first<Client>("SELECT * FROM clients WHERE businessId = ? AND serverId = ?", [
    businessId,
    serverId,
  ]);

export async function createLocalClient(businessId: string, name: string) {
  const client: Client = {
    id: newId(),
    businessId,
    serverId: null,
    name: name.trim(),
    syncStatus: "pending",
    error: null,
  };
  await upsert("clients", client);
  return client;
}

export const saveClient = (client: Client) => upsert("clients", client);
export const patchClient = (id: string, values: Partial<Client>) =>
  patch("clients", id, values);

// ---- Jobs ----

export const listJobs = (businessId: string) =>
  all<Job & { clientName: string }>(
    `SELECT jobs.*, clients.name AS clientName FROM jobs
     LEFT JOIN clients ON clients.id = jobs.clientId
     WHERE jobs.businessId = ?
     ORDER BY jobs.status, clients.name COLLATE NOCASE, jobs.name COLLATE NOCASE`,
    [businessId],
  );

export const getJob = (id: string) =>
  first<Job & { clientName: string; clientServerId: number | null }>(
    `SELECT jobs.*, clients.name AS clientName, clients.serverId AS clientServerId
     FROM jobs LEFT JOIN clients ON clients.id = jobs.clientId WHERE jobs.id = ?`,
    [id],
  );

/** Removes a job deleted on the web, unless the phone still has work on it. */
export async function deleteJobIfUnused(jobId: string) {
  if ((await countUnsentForJob(jobId)) > 0) return;
  await run(
    `DELETE FROM time_entries WHERE jobId = ? AND syncStatus = 'synced'`,
    [jobId],
  );
  await run("UPDATE receipts SET jobId = NULL WHERE jobId = ?", [jobId]);
  await run("DELETE FROM jobs WHERE id = ?", [jobId]);
}

export const getJobByServerId = (businessId: string, serverId: number) =>
  first<Job>("SELECT * FROM jobs WHERE businessId = ? AND serverId = ?", [
    businessId,
    serverId,
  ]);

export const saveJob = (job: Job) => upsert("jobs", job);
export const patchJob = (id: string, values: Partial<Job>) =>
  patch("jobs", id, values);

// ---- Hours ----

export type TimeEntryRow = TimeEntry & {
  jobName: string | null;
  clientName: string | null;
  invoiceNo: string | null;
};

const TIME_ENTRY_SELECT = `
  SELECT time_entries.*, jobs.name AS jobName, clients.name AS clientName,
    invoices.invoiceNo AS invoiceNo
  FROM time_entries
  LEFT JOIN jobs ON jobs.id = time_entries.jobId
  LEFT JOIN clients ON clients.id = jobs.clientId
  LEFT JOIN invoices ON invoices.businessId = time_entries.businessId
    AND invoices.serverId = time_entries.invoiceServerId`;

export const listTimeEntries = (businessId: string, fromDate: string) =>
  all<TimeEntryRow>(
    `${TIME_ENTRY_SELECT}
     WHERE time_entries.businessId = ? AND time_entries.date >= ?
       AND time_entries.syncStatus != 'deleting'
     ORDER BY time_entries.date DESC, time_entries.createdAt DESC`,
    [businessId, fromDate],
  );

export const listJobTimeEntries = (jobId: string) =>
  all<TimeEntryRow>(
    `${TIME_ENTRY_SELECT}
     WHERE time_entries.jobId = ? AND time_entries.syncStatus != 'deleting'
     ORDER BY time_entries.date DESC, time_entries.createdAt DESC`,
    [jobId],
  );

export const getTimeEntry = (id: string) =>
  first<TimeEntry>("SELECT * FROM time_entries WHERE id = ?", [id]);

export const saveTimeEntry = (entry: TimeEntry) =>
  upsert("time_entries", entry);
export const patchTimeEntry = (id: string, values: Partial<TimeEntry>) =>
  patch("time_entries", id, values);

/** Deletes an entry: right away if the server never had it. */
export async function deleteTimeEntry(entry: TimeEntry) {
  if (entry.serverId) {
    await patch("time_entries", entry.id, { syncStatus: "deleting" });
  } else {
    await run("DELETE FROM time_entries WHERE id = ?", [entry.id]);
  }
}

export const removeTimeEntryRow = (id: string) =>
  run("DELETE FROM time_entries WHERE id = ?", [id]);

export const listJobTimeEntriesAll = (jobId: string) =>
  all<TimeEntry>("SELECT * FROM time_entries WHERE jobId = ?", [jobId]);

export const listUnsentTimeEntries = (businessId: string) =>
  all<TimeEntry>(
    `SELECT * FROM time_entries WHERE businessId = ?
       AND syncStatus IN ('pending', 'dirty', 'deleting', 'error')
     ORDER BY date, createdAt`,
    [businessId],
  );

/** Sent hours marked to go on an invoice that are not on one yet. */
export const listEntriesToBill = (businessId: string) =>
  all<{
    id: string;
    jobServerId: number | null;
    serverId: number | null;
    billTo: string;
    invoiceServerId: number | null;
  }>(
    `SELECT time_entries.id, jobs.serverId AS jobServerId, time_entries.serverId,
       time_entries.billTo, time_entries.invoiceServerId
     FROM time_entries JOIN jobs ON jobs.id = time_entries.jobId
     WHERE time_entries.businessId = ? AND time_entries.billTo != ''
       AND time_entries.invoiceServerId IS NULL
       AND time_entries.syncStatus = 'synced'
     ORDER BY time_entries.date`,
    [businessId],
  );

/** Hours not on an invoice yet, for the unbilled totals. */
export const listUnbilledEntries = (businessId: string) =>
  all<TimeEntry>(
    `SELECT * FROM time_entries WHERE businessId = ? AND invoiceServerId IS NULL
       AND syncStatus != 'deleting'`,
    [businessId],
  );

/** Receipts billed back to a job that are not on an invoice yet. */
export const listUnbilledJobReceipts = (businessId: string) =>
  all<Receipt>(
    `SELECT * FROM receipts WHERE businessId = ? AND reimbursable = 1
       AND jobId IS NOT NULL AND invoiceServerId IS NULL`,
    [businessId],
  );

/** Hours and receipts of a job that the server doesn't have yet. */
export async function countUnsentForJob(jobId: string): Promise<number> {
  const a = await first<{ n: number }>(
    `SELECT COUNT(*) AS n FROM time_entries WHERE jobId = ? AND syncStatus != 'synced'`,
    [jobId],
  );
  const b = await first<{ n: number }>(
    `SELECT COUNT(*) AS n FROM receipts WHERE jobId = ? AND syncStatus != 'synced'`,
    [jobId],
  );
  return (a?.n ?? 0) + (b?.n ?? 0);
}

// ---- Receipts ----

export type ReceiptRow = Receipt & {
  jobName: string | null;
  clientName: string | null;
  categoryAccountName: string | null;
  invoiceNo: string | null;
};

export const listReceipts = (businessId: string) =>
  all<ReceiptRow>(
    `SELECT receipts.*, jobs.name AS jobName, clients.name AS clientName,
       accounts.name AS categoryAccountName, invoices.invoiceNo AS invoiceNo
     FROM receipts
     LEFT JOIN jobs ON jobs.id = receipts.jobId
     LEFT JOIN clients ON clients.id = receipts.clientId
     LEFT JOIN accounts ON accounts.businessId = receipts.businessId
       AND accounts.serverId = receipts.categoryAccountId
     LEFT JOIN invoices ON invoices.businessId = receipts.businessId
       AND invoices.serverId = receipts.invoiceServerId
     WHERE receipts.businessId = ?
     ORDER BY receipts.date DESC, receipts.createdAt DESC`,
    [businessId],
  );

export const listJobReceipts = (jobId: string) =>
  all<Receipt>("SELECT * FROM receipts WHERE jobId = ? ORDER BY date DESC", [
    jobId,
  ]);

export const getReceipt = (id: string) =>
  first<Receipt>("SELECT * FROM receipts WHERE id = ?", [id]);

export const saveReceipt = (receipt: Receipt) => upsert("receipts", receipt);
export const patchReceipt = (id: string, values: Partial<Receipt>) =>
  patch("receipts", id, values);
export const deleteReceiptRow = (id: string) =>
  run("DELETE FROM receipts WHERE id = ?", [id]);

// ---- Invoices ----

export const listInvoices = (businessId: string) =>
  all<Invoice>(
    `SELECT * FROM invoices WHERE businessId = ?
     ORDER BY isFullyPaid, invoiceDate DESC, serverId DESC`,
    [businessId],
  );

/** Invoices new lines can go on: the client's unpaid, not written off. */
/** Unpaid invoices in a business, newest first: ones a receipt can go on. */
export const listOpenInvoices = (businessId: string) =>
  all<Invoice>(
    `SELECT * FROM invoices WHERE businessId = ?
       AND isFullyPaid = 0 AND isWrittenOff = 0
     ORDER BY invoiceDate DESC, serverId DESC`,
    [businessId],
  );

export const listOpenInvoicesForClient = (
  businessId: string,
  clientServerId: number,
) =>
  all<Invoice>(
    `SELECT * FROM invoices WHERE businessId = ? AND clientServerId = ?
       AND isFullyPaid = 0 AND isWrittenOff = 0
     ORDER BY invoiceDate DESC, serverId DESC`,
    [businessId, clientServerId],
  );

export const getInvoice = (businessId: string, serverId: number) =>
  first<Invoice>(
    "SELECT * FROM invoices WHERE businessId = ? AND serverId = ?",
    [businessId, serverId],
  );

export async function replaceInvoices(businessId: string, invoices: Invoice[]) {
  const db = await getDb();
  const keepLines = new Map(
    (
      await db.getAllAsync<{ serverId: number; linesJson: string | null }>(
        "SELECT serverId, linesJson FROM invoices WHERE businessId = ?",
        [businessId],
      )
    ).map((r) => [r.serverId, r.linesJson]),
  );
  await db.withTransactionAsync(async () => {
    const txn = db;
    await txn.runAsync("DELETE FROM invoices WHERE businessId = ?", [
      businessId,
    ]);
    for (const inv of invoices) {
      await txn.runAsync(
        `INSERT OR REPLACE INTO invoices (businessId, serverId, invoiceNo, clientServerId,
          clientName, invoiceDate, dueDate, total, dueAmount, isDelivered, isFullyPaid,
          isWrittenOff, linesJson) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          businessId,
          inv.serverId,
          inv.invoiceNo,
          inv.clientServerId,
          inv.clientName,
          inv.invoiceDate,
          inv.dueDate,
          inv.total,
          inv.dueAmount,
          inv.isDelivered,
          inv.isFullyPaid,
          inv.isWrittenOff,
          inv.linesJson ?? keepLines.get(inv.serverId) ?? null,
        ],
      );
    }
  });
}

/** Saves one invoice as the server has it now. */
export const replaceInvoice = (invoice: Invoice) => upsert("invoices", invoice);

/** Removes a deleted invoice and frees the hours and receipts billed on it. */
export async function removeInvoice(businessId: string, serverId: number) {
  const db = await getDb();
  await db.withTransactionAsync(async () => {
    await db.runAsync(
      "DELETE FROM invoices WHERE businessId = ? AND serverId = ?",
      [businessId, serverId],
    );
    await db.runAsync(
      "UPDATE time_entries SET invoiceServerId = NULL WHERE businessId = ? AND invoiceServerId = ?",
      [businessId, serverId],
    );
    await db.runAsync(
      "UPDATE receipts SET invoiceServerId = NULL WHERE businessId = ? AND invoiceServerId = ?",
      [businessId, serverId],
    );
  });
}

export async function saveInvoiceLines(
  businessId: string,
  serverId: number,
  linesJson: string,
) {
  await run(
    "UPDATE invoices SET linesJson = ? WHERE businessId = ? AND serverId = ?",
    [linesJson, businessId, serverId],
  );
}

// ---- Bill requests ----

export const listBillRequests = (businessId: string) =>
  all<BillRequest & { jobName: string | null }>(
    `SELECT bill_requests.*, jobs.name AS jobName FROM bill_requests
     LEFT JOIN jobs ON jobs.id = bill_requests.jobId
     WHERE bill_requests.businessId = ? AND bill_requests.syncStatus != 'synced'
     ORDER BY bill_requests.createdAt`,
    [businessId],
  );

export async function createBillRequest(
  businessId: string,
  jobId: string,
  invoiceServerId: number | null,
) {
  const request: BillRequest = {
    id: newId(),
    businessId,
    jobId,
    invoiceServerId,
    syncStatus: "pending",
    error: null,
    resultInvoiceId: null,
    createdAt: nowISO(),
  };
  await upsert("bill_requests", request);
  return request;
}

export const patchBillRequest = (id: string, values: Partial<BillRequest>) =>
  patch("bill_requests", id, values);
export const deleteBillRequest = (id: string) =>
  run("DELETE FROM bill_requests WHERE id = ?", [id]);

// ---- Counts for the sync badge ----

const UNSENT: SyncStatus[] = [
  "pending",
  "dirty",
  "deleting",
  "needs_info",
  "error",
];

export async function countUnsent(businessId: string): Promise<number> {
  const marks = UNSENT.map(() => "?").join(", ");
  const tables = [
    "clients",
    "jobs",
    "time_entries",
    "receipts",
    "bill_requests",
  ];
  let total = 0;
  for (const table of tables) {
    const row = await first<{ n: number }>(
      `SELECT COUNT(*) AS n FROM ${table} WHERE businessId = ? AND syncStatus IN (${marks})`,
      [businessId, ...UNSENT],
    );
    total += row?.n ?? 0;
  }
  return total;
}

/**
 * Moves what was saved before signing in into a business, so it is sent on
 * the next sync. Receipts without a category or paid-from account wait for
 * one to be picked.
 */
export async function moveLocalRecords(
  fromBusinessId: string,
  toBusinessId: string,
) {
  const db = await getDb();
  await db.withTransactionAsync(async () => {
    const txn = db;
    for (const table of ["clients", "jobs", "time_entries", "bill_requests"]) {
      await txn.runAsync(
        `UPDATE ${table} SET businessId = ? WHERE businessId = ?`,
        [toBusinessId, fromBusinessId],
      );
    }
    await txn.runAsync(
      `UPDATE receipts SET businessId = ?, syncStatus = 'pending'
       WHERE businessId = ?`,
      [toBusinessId, fromBusinessId],
    );
  });
}

export async function countRecords(businessId: string): Promise<number> {
  let total = 0;
  for (const table of ["clients", "jobs", "time_entries", "receipts"]) {
    const row = await first<{ n: number }>(
      `SELECT COUNT(*) AS n FROM ${table} WHERE businessId = ?`,
      [businessId],
    );
    total += row?.n ?? 0;
  }
  return total;
}
