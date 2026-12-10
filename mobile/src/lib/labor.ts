/**
 * Hours, day rates and overtime: the same rules ProBooks uses on the server
 * (packages/server/src/modules/Jobs/utils.ts), so what the phone shows is
 * what the invoice will say.
 */

/** Overtime is billed at this multiple of the hourly rate unless a job sets its own. */
export const DEFAULT_OVERTIME_MULTIPLIER = 1.5;

/** Double time is billed at this multiple of the hourly rate unless a job sets its own. */
export const DEFAULT_DOUBLE_TIME_MULTIPLIER = 2;

export type EntryType = "hours" | "days" | "weeks";

export interface JobRates {
  hourlyRate?: number | null;
  dayRate?: number | null;
  weekRate?: number | null;
  perDiemRate?: number | null;
  overtimeBillable?: boolean;
  overtimeRate?: number | null;
  doubleTimeRate?: number | null;
}

export interface EntryLike {
  entryType: EntryType;
  quantity: number;
  overtimeHours?: number | null;
  rate?: number | null;
  overtimeRate?: number | null;
  doubleTimeHours?: number | null;
  doubleTimeRate?: number | null;
  perDiemDays?: number | null;
  perDiemRate?: number | null;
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

/**
 * The double time rate of a job: its own, or 2x the hourly rate. Zero when
 * overtime is not billed on the job.
 */
export function getJobDoubleTimeRate(job: JobRates): number {
  if (!job.overtimeBillable) return 0;
  if (job.doubleTimeRate !== null && job.doubleTimeRate !== undefined) {
    return Number(job.doubleTimeRate);
  }
  return roundMoney(
    Number(job.hourlyRate || 0) * DEFAULT_DOUBLE_TIME_MULTIPLIER,
  );
}

/** The job's default rate for an entry type. */
export function getJobEntryRate(job: JobRates, type: EntryType): number {
  const rate =
    type === "days"
      ? job.dayRate
      : type === "weeks"
        ? job.weekRate
        : job.hourlyRate;
  return Number(rate || 0);
}

/** The rates an entry bills at: its own, or the job's. */
export function getEntryRates(entry: EntryLike, job: JobRates) {
  const rate = entry.rate ?? getJobEntryRate(job, entry.entryType);
  const hourly = entry.entryType === "hours";
  const overtimeHours = hourly ? Number(entry.overtimeHours || 0) : 0;
  const overtimeRate =
    overtimeHours > 0 ? (entry.overtimeRate ?? getJobOvertimeRate(job)) : 0;
  const doubleTimeHours = hourly ? Number(entry.doubleTimeHours || 0) : 0;
  const doubleTimeRate =
    doubleTimeHours > 0
      ? (entry.doubleTimeRate ?? getJobDoubleTimeRate(job))
      : 0;
  const perDiemDays = Number(entry.perDiemDays || 0);
  const perDiemRate =
    perDiemDays > 0 ? (entry.perDiemRate ?? Number(job.perDiemRate || 0)) : 0;
  return {
    rate: Number(rate),
    overtimeHours,
    overtimeRate: Number(overtimeRate),
    doubleTimeHours,
    doubleTimeRate: Number(doubleTimeRate),
    perDiemDays,
    perDiemRate: Number(perDiemRate),
  };
}

/** What an entry bills: regular time, overtime, double time and per diem. */
export function getEntryAmount(entry: EntryLike, job: JobRates): number {
  const r = getEntryRates(entry, job);
  return roundMoney(
    Number(entry.quantity) * r.rate +
      r.overtimeHours * r.overtimeRate +
      r.doubleTimeHours * r.doubleTimeRate +
      r.perDiemDays * r.perDiemRate,
  );
}

/**
 * Splits hours worked in a day into regular, overtime and double time hours:
 * past the overtime threshold (8 by default) is overtime, and past the double
 * time threshold (off when 0) is double time, when the job bills overtime.
 */
export function splitHours(
  totalHours: number,
  overtimeBillable: boolean,
  overtimeAfter = 8,
  doubleTimeAfter = 0,
): { regular: number; overtime: number; doubleTime: number } {
  const total = Math.max(0, totalHours);
  if (!overtimeBillable) {
    return { regular: roundHours(total), overtime: 0, doubleTime: 0 };
  }
  const dtStart =
    doubleTimeAfter > 0 ? Math.max(doubleTimeAfter, overtimeAfter) : Infinity;
  const regular = Math.min(total, overtimeAfter);
  const overtime = Math.max(0, Math.min(total, dtStart) - overtimeAfter);
  const doubleTime = Math.max(0, total - dtStart);
  return {
    regular: roundHours(regular),
    overtime: roundHours(overtime),
    doubleTime: roundHours(doubleTime),
  };
}

/** Regular and overtime hours only (no double time). */
export function splitOvertime(
  totalHours: number,
  overtimeBillable: boolean,
  thresholdHours = 8,
): { regular: number; overtime: number } {
  const { regular, overtime } = splitHours(
    totalHours,
    overtimeBillable,
    thresholdHours,
  );
  return { regular, overtime };
}

/** Rounds hours to the nearest quarter hour. */
export function roundHours(hours: number, step = 0.25): number {
  return Math.round(hours / step) * step;
}

/**
 * Hours between two times of day ("HH:mm"), rounded to the quarter hour. An
 * end before the start means the work ran past midnight.
 */
export function hoursBetweenTimes(start: string, end: string): number {
  const toMin = (t: string) => {
    const [h, m] = t.split(":").map(Number);
    return (h || 0) * 60 + (m || 0);
  };
  let minutes = toMin(end) - toMin(start);
  if (minutes < 0) minutes += 24 * 60;
  return roundHours(minutes / 60);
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

/** "8 hrs + 2 OT + 1 DT", "1 day + per diem", "1 week" */
export function describeEntry(entry: EntryLike): string {
  const q = Number(entry.quantity);
  const parts: string[] = [];
  if (entry.entryType === "days") {
    parts.push(`${formatQuantity(q)} ${q === 1 ? "day" : "days"}`);
  } else if (entry.entryType === "weeks") {
    parts.push(`${formatQuantity(q)} ${q === 1 ? "week" : "weeks"}`);
  } else {
    if (q > 0 || !(Number(entry.overtimeHours) > 0))
      parts.push(`${formatQuantity(q)} ${q === 1 ? "hr" : "hrs"}`);
    const ot = Number(entry.overtimeHours || 0);
    const dt = Number(entry.doubleTimeHours || 0);
    if (ot > 0) parts.push(`${formatQuantity(ot)} OT`);
    if (dt > 0) parts.push(`${formatQuantity(dt)} DT`);
  }
  const pd = Number(entry.perDiemDays || 0);
  if (pd > 0)
    parts.push(pd === 1 ? "per diem" : `${formatQuantity(pd)} per diem`);
  return parts.join(" + ");
}

/** The rates of a saved job (its overtime flag is stored as 0/1). */
export function jobRates(
  job:
    | (Omit<JobRates, "overtimeBillable"> & {
        overtimeBillable?: boolean | number | null;
      })
    | null
    | undefined,
): JobRates {
  return {
    hourlyRate: job?.hourlyRate,
    dayRate: job?.dayRate,
    weekRate: job?.weekRate,
    perDiemRate: job?.perDiemRate,
    overtimeBillable: !!job?.overtimeBillable,
    overtimeRate: job?.overtimeRate,
    doubleTimeRate: job?.doubleTimeRate,
  };
}
