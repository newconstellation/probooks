/**
 * Groups hours marked "bill on an invoice" into one request per job and
 * invoice, so a day of entries for "a new invoice" becomes one invoice, not
 * one invoice per entry.
 */

export interface BillableEntry {
  id: string;
  jobServerId: number | null;
  serverId: number | null;
  billTo: string;
  invoiceServerId: number | null;
}

export interface BillingGroup {
  jobServerId: number;
  /** null: a new draft invoice. */
  invoiceId: number | null;
  entryIds: string[];
  laborEntryIds: number[];
}

export function planBilling(entries: BillableEntry[]): BillingGroup[] {
  const groups = new Map<string, BillingGroup>();
  for (const entry of entries) {
    if (!entry.billTo || entry.invoiceServerId) continue;
    if (!entry.serverId || !entry.jobServerId) continue;
    const invoiceId = entry.billTo === "new" ? null : Number(entry.billTo);
    if (invoiceId !== null && !Number.isFinite(invoiceId)) continue;
    const key = `${entry.jobServerId}:${invoiceId ?? "new"}`;
    const group = groups.get(key) || {
      jobServerId: entry.jobServerId,
      invoiceId,
      entryIds: [],
      laborEntryIds: [],
    };
    group.entryIds.push(entry.id);
    group.laborEntryIds.push(entry.serverId);
    groups.set(key, group);
  }
  return [...groups.values()];
}
