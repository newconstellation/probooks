/** Where an hours entry stands with invoicing, in plain words. */
export function billingLabel(entry: {
  billTo: string;
  invoiceServerId: number | null;
  invoiceNo?: string | null;
}): string {
  if (entry.invoiceServerId)
    return `On invoice ${entry.invoiceNo || ""}`.trim();
  if (entry.billTo === "new") return "Goes on a new invoice";
  if (entry.billTo) return "Goes on an open invoice";
  return "Not billed yet";
}
