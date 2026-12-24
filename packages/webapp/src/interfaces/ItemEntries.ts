import type { Batch } from '@/ee/batches/hooks/query/queries';

export interface ItemEntryBatchAllocation {
  id?: number;
  batchId: number;
  quantity: number;
  batch?: Batch | null;
}

export interface ItemEntry {
  index: number;
  itemId: number;
  description: string;
  serviceDate?: string | null;
  /** Bills the line by its hours. Only kept in the form. */
  workHoursEnabled?: boolean;
  workStart?: string | null;
  workEnd?: string | null;
  dayRate?: string | number | null;
  overtimeAfter?: string | number | null;
  overtimeRate?: string | number | null;
  doubleTimeAfter?: string | number | null;
  doubleTimeRate?: string | number | null;
  quantity: number;
  rate: number;
  discount: number;
  taxRateId: number;
  taxRate: number;
  taxAmount: number;
  /** @deprecated Use `batches` instead. Kept for backwards compatibility. */
  batchId?: number | null;
  /** @deprecated Use `batches` instead. Kept for backwards compatibility. */
  batch?: Batch | null;
  batches?: ItemEntryBatchAllocation[];
}
