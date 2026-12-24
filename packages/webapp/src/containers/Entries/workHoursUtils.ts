import { calculateWorkHours } from '@bigcapital/utils';

/** Used until the company sets its own in the invoices preferences. */
const DEFAULT_OVERTIME_AFTER = 10;
const DEFAULT_DOUBLE_TIME_AFTER = 14;

export interface WorkHoursDefaults {
  overtimeAfter?: number | string | null;
  doubleTimeAfter?: number | string | null;
}

type FieldValue = string | number | null;

export interface WorkHoursRow {
  rate?: string | number;
  quantity?: string | number;
  /** Bills the line by its hours. Only kept in the form. */
  workHoursEnabled?: boolean;
  workStart?: string | null;
  workEnd?: string | null;
  dayRate?: FieldValue;
  overtimeAfter?: FieldValue;
  overtimeRate?: FieldValue;
  doubleTimeAfter?: FieldValue;
  doubleTimeRate?: FieldValue;
}

/** The work hours of a line without any. */
export const emptyWorkHours = {
  workHoursEnabled: false,
  workStart: '',
  workEnd: '',
  dayRate: '',
  overtimeAfter: '',
  overtimeRate: '',
  doubleTimeAfter: '',
  doubleTimeRate: '',
};

/**
 * Changes the work hours of a line and works out its rate again. Until both
 * times are set the line is billed at its day rate.
 */
export function updateWorkHours(
  row: WorkHoursRow,
  patch: Partial<WorkHoursRow>,
): Partial<WorkHoursRow> {
  const next = { ...row, ...patch };
  const result = calculateWorkHours(next);

  return { ...patch, rate: result ? result.total : (next.dayRate ?? '') };
}

/**
 * Starts billing a line by its hours, with its rate as the day rate.
 */
export function enableWorkHours(
  row: WorkHoursRow,
  defaults: WorkHoursDefaults = {},
): Partial<WorkHoursRow> {
  return {
    ...emptyWorkHours,
    workHoursEnabled: true,
    dayRate: row.rate ?? '',
    overtimeAfter: defaults.overtimeAfter || DEFAULT_OVERTIME_AFTER,
    doubleTimeAfter: defaults.doubleTimeAfter || DEFAULT_DOUBLE_TIME_AFTER,
    quantity: row.quantity || 1,
  };
}

/**
 * Stops billing a line by its hours. The day rate goes back to being its rate.
 */
export function clearWorkHours(row: WorkHoursRow): Partial<WorkHoursRow> {
  return { ...emptyWorkHours, rate: row.dayRate ?? '' };
}

/**
 * The patch of a line that got a new service. A line billed by its hours keeps
 * them, and takes the price of the service as its day rate when it has one.
 */
export function applyItemToWorkHours<T extends WorkHoursRow>(
  row: WorkHoursRow | undefined,
  newRow: T,
): T {
  if (!row?.workHoursEnabled) return newRow;

  const dayRate = Number(newRow.rate) > 0 ? newRow.rate : row.dayRate;
  return {
    ...newRow,
    ...updateWorkHours(row, { dayRate }),
    quantity: row.quantity || newRow.quantity,
  };
}

/**
 * The work hours to save with a line: numbers, and nothing at all unless the
 * line has both times.
 */
export function getWorkHoursRequest(row: WorkHoursRow) {
  if (!row.workHoursEnabled || !calculateWorkHours(row)) return {};

  const toNumber = (value?: FieldValue) =>
    value === '' || value === null || value === undefined
      ? null
      : Number(value);

  return {
    workStart: row.workStart,
    workEnd: row.workEnd,
    dayRate: toNumber(row.dayRate),
    overtimeAfter: toNumber(row.overtimeAfter),
    overtimeRate: toNumber(row.overtimeRate),
    doubleTimeAfter: toNumber(row.doubleTimeAfter),
    doubleTimeRate: toNumber(row.doubleTimeRate),
  };
}
