import type { EntryType } from "./labor";

/**
 * Where a record is in its trip to the ProBooks server.
 * - pending: made on the phone, not sent yet
 * - dirty: changed on the phone after it was sent
 * - deleting: deleted on the phone, the server copy still has to go
 * - needs_info: can't be sent until something is filled in
 * - error: the server refused it; `error` says why
 * - synced: the server has it
 */
export type SyncStatus =
  | "pending"
  | "dirty"
  | "deleting"
  | "needs_info"
  | "error"
  | "synced";

/** Records made before signing in belong to this business. */
export const LOCAL_BUSINESS_ID = "local";

export interface Business {
  id: string;
  name: string;
  currency: string;
  syncedAt: string | null;
}

export interface Account {
  businessId: string;
  serverId: number;
  name: string;
  accountType: string;
}

export interface Client {
  id: string;
  businessId: string;
  serverId: number | null;
  name: string;
  syncStatus: SyncStatus;
  error: string | null;
}

export interface Job {
  id: string;
  businessId: string;
  serverId: number | null;
  clientId: string;
  name: string;
  status: "active" | "completed";
  hourlyRate: number | null;
  dayRate: number | null;
  overtimeBillable: number; // 0 | 1
  overtimeRate: number | null;
  weekRate: number | null;
  perDiemRate: number | null;
  doubleTimeRate: number | null;
  notes: string | null;
  syncStatus: SyncStatus;
  error: string | null;
}

export interface TimeEntry {
  id: string;
  businessId: string;
  jobId: string;
  date: string;
  entryType: EntryType;
  quantity: number;
  overtimeHours: number;
  rate: number | null;
  overtimeRate: number | null;
  doubleTimeHours: number;
  doubleTimeRate: number | null;
  perDiemDays: number;
  perDiemRate: number | null;
  /** Start and end time of day ("HH:mm"), kept on the phone only. */
  startTime: string | null;
  endTime: string | null;
  description: string | null;
  /** '' = bill later, 'new' = a new invoice, or an invoice's server id. */
  billTo: string;
  serverId: number | null;
  invoiceServerId: number | null;
  syncStatus: SyncStatus;
  error: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface Receipt {
  id: string;
  businessId: string;
  photoUri: string | null;
  amount: number;
  date: string;
  description: string | null;
  tag: string;
  categoryAccountId: number | null;
  /** A category account to create on the first sync (from a quick tag). */
  categoryName: string | null;
  paidFromAccountId: number | null;
  reimbursable: number; // 0 | 1
  clientId: string | null;
  jobId: string | null;
  invoiceServerId: number | null;
  attachmentKey: string | null;
  serverId: number | null;
  syncStatus: SyncStatus;
  error: string | null;
  createdAt: string;
}

export interface InvoiceLine {
  description: string;
  quantity: number;
  rate: number;
  amount: number;
}

export interface Invoice {
  businessId: string;
  serverId: number;
  invoiceNo: string | null;
  clientServerId: number | null;
  clientName: string | null;
  invoiceDate: string | null;
  dueDate: string | null;
  total: number;
  dueAmount: number;
  isDelivered: number;
  isFullyPaid: number;
  isWrittenOff: number;
  /** JSON InvoiceLine[] once the invoice was opened online. */
  linesJson: string | null;
}

/** "Bill this job": queued until the job's hours and receipts are sent. */
export interface BillRequest {
  id: string;
  businessId: string;
  jobId: string;
  invoiceServerId: number | null;
  syncStatus: SyncStatus;
  error: string | null;
  resultInvoiceId: number | null;
  createdAt: string;
}

export interface TimerState {
  jobId: string;
  startedAt: number;
  businessId: string;
}
