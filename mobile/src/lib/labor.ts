/**
 * Hours, day rates and overtime: the same rules ProBooks uses on the server
 * (packages/server/src/modules/Jobs/utils.ts), so what the phone shows is
 * what the invoice will say.
 */

/** Overtime is billed at this multiple of the hourly rate unless a job sets its own. */
export const DEFAULT_OVERTIME_MULTIPLIER = 1.5;

export type EntryType = "hours" | "days";

export interface JobRates {
  hourlyRate?: number | null;
  dayRate?: number | null;
  overtimeBillable?: boolean;
  overtimeRate?: number | null;
}

export interface EntryLike {
  entryType: EntryType;
  quantity: number;
  overtimeHours?: number | null;
  rate?: number | null;
  overtimeRate?: number | null;
}

export function roundMoney(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * The overtime rate of a job: its own, or 1.5x the hourly rate. Zero when
 * overtime is not billed on the job.
 */
export function getJobOvertimeRate(job: JobRates): number {
  if (!job.overtimeBillable) return 0;
  if (job.overtimeRate !== null && job.overtimeRate !== undefined) {
    return Number(job.overtimeRate);
  }
  return roundMoney(Number(job.hourlyRate || 0) * DEFAULT_OVERTIME_MULTIPLIER);
}

/** The job's default rate for an entry type. */
export function getJobEntryRate(job: JobRates, type: EntryType): number {
  return Number((type === "days" ? job.dayRate : job.hourlyRate) || 0);
}

/** The rates an entry bills at: its own, or the job's. */
export function getEntryRates(entry: EntryLike, job: JobRates) {
  const rate = entry.rate ?? getJobEntryRate(job, entry.entryType);
  const overtimeHours =
    entry.entryType === "hours" ? Number(entry.overtimeHours || 0) : 0;
  const overtimeRate =
    overtimeHours > 0 ? (entry.overtimeRate ?? getJobOvertimeRate(job)) : 0;
  return {
    rate: Number(rate),
    overtimeHours,
    overtimeRate: Number(overtimeRate),
  };
}

/** What an entry bills: regular hours or days, plus overtime hours. */
export function getEntryAmount(entry: EntryLike, job: JobRates): number {
  const { rate, overtimeHours, overtimeRate } = getEntryRates(entry, job);
  return roundMoney(
    Number(entry.quantity) * rate + overtimeHours * overtimeRate,
  );
}

/**
 * Splits hours worked into regular and overtime hours: anything past the
 * threshold (8 hours a day by default) is overtime, when the job bills it.
 */
export function splitOvertime(
  totalHours: number,
  overtimeBillable: boolean,
  thresholdHours = 8,
): { regular: number; overtime: number } {
  const total = Math.max(0, totalHours);
  if (!overtimeBillable || total <= thresholdHours) {
    return { regular: roundHours(total), overtime: 0 };
  }
  return {
    regular: roundHours(thresholdHours),
    overtime: roundHours(total - thresholdHours),
  };
}

/** Rounds hours to the nearest quarter hour. */
export function roundHours(hours: number, step = 0.25): number {
  return Math.round(hours / step) * step;
}

/** Hours between two times, rounded to the nearest quarter hour. */
export function hoursBetween(startMs: number, endMs: number): number {
  return roundHours(Math.max(0, endMs - startMs) / 3_600_000);
}

/** "2:05:09" for a running timer. */
export function formatElapsed(ms: number): string {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  const s = totalSeconds % 60;
  return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

/** "8", "7.5", "0.25" */
export function formatQuantity(value: number): string {
  if (Number.isInteger(value)) return String(value);
  return String(Math.round(value * 100) / 100);
}

/** "8 hrs + 2 OT", "1 day" */
export function describeEntry(entry: EntryLike): string {
  const q = Number(entry.quantity);
  if (entry.entryType === "days") {
    return `${formatQuantity(q)} ${q === 1 ? "day" : "days"}`;
  }
  const ot = Number(entry.overtimeHours || 0);
  const base = `${formatQuantity(q)} ${q === 1 ? "hr" : "hrs"}`;
  return ot > 0 ? `${base} + ${formatQuantity(ot)} OT` : base;
}
