/**
 * Pure helpers for the bulk receipts page. Kept free of app imports so they
 * can be tested with plain `node --test`.
 */
import type { ReceiptCaptureValues } from '../utils';

export type BulkStatus = 'todo' | 'saving' | 'saved' | 'error';

export interface BulkReceipt {
  id: string;
  fileName: string;
  fileType: string;
  fileSize: number;
  /** When the receipt was added to the batch (ms since epoch). */
  addedAt: number;
  /** True while the date is still the guess from the file, not one typed in. */
  dateGuessed: boolean;
  values: ReceiptCaptureValues;
  status: BulkStatus;
  error?: string;
}

export type BulkFilter = 'all' | 'todo' | 'ready' | 'saved';
export type BulkSort = 'added' | 'date' | 'amount' | 'tag';

const pad = (n: number) => String(n).padStart(2, '0');

function isoFromParts(y: number, m: number, d: number): string | null {
  if (y < 1990 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return null;
  const date = new Date(Date.UTC(y, m - 1, d));
  if (date.getUTCMonth() !== m - 1) return null;
  return `${y}-${pad(m)}-${pad(d)}`;
}

/**
 * Guesses a receipt's date: a date in the file name wins (IMG_20230514_…,
 * Scan 2023-05-14, receipt 05-14-2023), then the file's modified date, which
 * for phone photos is usually when it was taken.
 */
export function guessReceiptDate(
  fileName: string,
  lastModified: number | undefined,
  today: string,
): string {
  const name = fileName || '';
  const ymd = name.match(
    /(?:^|\D)((?:19|20)\d{2})[-_. ]?(\d{2})[-_. ]?(\d{2})(?:\D|$)/,
  );
  if (ymd) {
    const iso = isoFromParts(+ymd[1], +ymd[2], +ymd[3]);
    if (iso) return iso;
  }
  const mdy = name.match(
    /(?:^|\D)(\d{1,2})[-_. ](\d{1,2})[-_. ]((?:19|20)\d{2})(?:\D|$)/,
  );
  if (mdy) {
    const iso = isoFromParts(+mdy[3], +mdy[1], +mdy[2]);
    if (iso) return iso;
  }
  if (lastModified && Number.isFinite(lastModified)) {
    const d = new Date(lastModified);
    const iso = isoFromParts(d.getFullYear(), d.getMonth() + 1, d.getDate());
    if (iso && iso <= today) return iso;
  }
  return today;
}

/** Same rules as the Snap receipt amount box. */
export function parseBulkAmount(input: string): number | null {
  const cleaned = (input || '').replace(/[^0-9.]/g, '');
  if (!cleaned || cleaned.split('.').length > 2) return null;
  const value = Math.round(parseFloat(cleaned) * 100) / 100;
  return Number.isFinite(value) && value > 0 ? value : null;
}

/**
 * What still has to be filled in before a receipt can be saved, in plain
 * words. Empty means it is ready.
 */
export function missingFields(values: ReceiptCaptureValues): string[] {
  const missing: string[] = [];
  if (parseBulkAmount(values.amount) === null) missing.push('total');
  if (!values.date) missing.push('date');
  if (!values.categoryAccountId) missing.push('category');
  if (!values.paidFromAccountId) missing.push('paid with');
  if (values.reimbursable && !values.reimburseCustomerId)
    missing.push('client');
  return missing;
}

export function isReady(receipt: BulkReceipt): boolean {
  return (
    receipt.status !== 'saved' && missingFields(receipt.values).length === 0
  );
}

export function matchesFilter(receipt: BulkReceipt, filter: BulkFilter) {
  switch (filter) {
    case 'saved':
      return receipt.status === 'saved';
    case 'ready':
      return isReady(receipt);
    case 'todo':
      return receipt.status !== 'saved' && !isReady(receipt);
    default:
      return true;
  }
}

/**
 * Filters and sorts the batch. Sorting is stable: ties keep the order the
 * receipts were added in.
 */
export function viewReceipts(
  receipts: BulkReceipt[],
  filter: BulkFilter,
  sort: BulkSort,
  tagLabel: (tag: string) => string = (t) => t,
): BulkReceipt[] {
  const list = receipts
    .map((r, i) => ({ r, i }))
    .filter(({ r }) => matchesFilter(r, filter));

  const compare = (a: BulkReceipt, b: BulkReceipt): number => {
    switch (sort) {
      case 'date':
        return (a.values.date || '9999').localeCompare(b.values.date || '9999');
      case 'amount':
        return (
          (parseBulkAmount(b.values.amount) ?? -1) -
          (parseBulkAmount(a.values.amount) ?? -1)
        );
      case 'tag':
        return tagLabel(a.values.receiptTag).localeCompare(
          tagLabel(b.values.receiptTag),
        );
      default:
        return a.addedAt - b.addedAt;
    }
  };

  return list.sort((x, y) => compare(x.r, y.r) || x.i - y.i).map(({ r }) => r);
}

/**
 * Applies the same change to several receipts. Saved receipts are left alone,
 * and a receipt that failed to save goes back to "to do" so it can be retried.
 */
export function applyToReceipts(
  receipts: BulkReceipt[],
  ids: Set<string>,
  patch: (values: ReceiptCaptureValues) => Partial<ReceiptCaptureValues>,
): BulkReceipt[] {
  return receipts.map((r) => {
    if (!ids.has(r.id) || r.status === 'saved' || r.status === 'saving')
      return r;
    const change = patch(r.values);
    return {
      ...r,
      values: { ...r.values, ...change },
      dateGuessed: 'date' in change ? false : r.dateGuessed,
      status: r.status === 'error' ? 'todo' : r.status,
      error: undefined,
    };
  });
}

export interface BulkSummary {
  total: number;
  todo: number;
  ready: number;
  saved: number;
  failed: number;
  readyAmount: number;
  savedAmount: number;
}

export function summarize(receipts: BulkReceipt[]): BulkSummary {
  const summary: BulkSummary = {
    total: receipts.length,
    todo: 0,
    ready: 0,
    saved: 0,
    failed: 0,
    readyAmount: 0,
    savedAmount: 0,
  };
  for (const r of receipts) {
    const amount = parseBulkAmount(r.values.amount) ?? 0;
    if (r.status === 'saved') {
      summary.saved += 1;
      summary.savedAmount += amount;
      continue;
    }
    if (r.status === 'error') summary.failed += 1;
    if (isReady(r)) {
      summary.ready += 1;
      summary.readyAmount += amount;
    } else {
      summary.todo += 1;
    }
  }
  summary.readyAmount = Math.round(summary.readyAmount * 100) / 100;
  summary.savedAmount = Math.round(summary.savedAmount * 100) / 100;
  return summary;
}

/**
 * Receipts that look like the same one added twice: same total and date, or
 * the same file. Returns the ids of every receipt that has a twin.
 */
export function findLikelyDuplicates(receipts: BulkReceipt[]): Set<string> {
  const seen = new Map<string, string>();
  const dupes = new Set<string>();
  for (const r of receipts) {
    const amount = parseBulkAmount(r.values.amount);
    const keys = [`file:${r.fileName}:${r.fileSize}`];
    if (amount !== null && r.values.date)
      keys.push(`amt:${amount}:${r.values.date}`);
    for (const key of keys) {
      const other = seen.get(key);
      if (other) {
        dupes.add(other);
        dupes.add(r.id);
      } else {
        seen.set(key, r.id);
      }
    }
  }
  return dupes;
}

/** Next receipt in the visible list that still needs work, after `currentId`. */
export function nextToDo(list: BulkReceipt[], currentId: string | null) {
  const start = list.findIndex((r) => r.id === currentId);
  const ordered = [...list.slice(start + 1), ...list.slice(0, start + 1)];
  return (
    ordered.find((r) => r.id !== currentId && r.status !== 'saved') || null
  );
}

export const ACCEPTED_RECEIPT_TYPES = 'image/*,application/pdf,.heic,.heif';

export function isAcceptedReceiptFile(file: { type: string; name: string }) {
  return (
    file.type.startsWith('image/') ||
    file.type === 'application/pdf' ||
    /\.(pdf|heic|heif|jpe?g|png|webp|gif)$/i.test(file.name)
  );
}

export function isPdf(receipt: Pick<BulkReceipt, 'fileType' | 'fileName'>) {
  return (
    receipt.fileType === 'application/pdf' || /\.pdf$/i.test(receipt.fileName)
  );
}
