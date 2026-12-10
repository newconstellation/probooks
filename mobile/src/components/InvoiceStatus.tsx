import React from "react";
import { todayISO } from "../lib/dates";
import type { Invoice } from "../lib/types";
import { Pill } from "./ui";

export function InvoiceStatus({ invoice: inv }: { invoice: Invoice }) {
  if (inv.isWrittenOff) return <Pill label="Written off" tone="neutral" />;
  if (inv.isFullyPaid) return <Pill label="Paid" tone="success" />;
  if (!inv.isDelivered) return <Pill label="Draft" tone="neutral" />;
  if (inv.dueDate && inv.dueDate < todayISO())
    return <Pill label="Overdue" tone="danger" />;
  return <Pill label="Open" tone="primary" />;
}
