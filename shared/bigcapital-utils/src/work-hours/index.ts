/** Overtime is billed at this multiple of the day's base hour by default. */
export const WORK_OVERTIME_MULTIPLIER = 1.5;

/** Double time is billed at this multiple of the day's base hour by default. */
export const WORK_DOUBLE_TIME_MULTIPLIER = 2;

const MINUTES_PER_DAY = 24 * 60;
const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

type Numeric = number | string | null | undefined;

/**
 * The hours worked on a day and the rates they are billed at. The day rate is
 * a flat amount for the hours before overtime.
 */
export interface WorkHoursInput {
  /** `HH:mm`. */
  workStart?: string | null;
  /** `HH:mm`, on the next day when it is not after the start. */
  workEnd?: string | null;
  dayRate?: Numeric;
  overtimeAfter?: Numeric;
  /** Per hour. 1.5x the day's base hour when empty. */
  overtimeRate?: Numeric;
  doubleTimeAfter?: Numeric;
  /** Per hour. 2x the day's base hour when empty. */
  doubleTimeRate?: Numeric;
}

export interface WorkHoursLine {
  kind: 'day' | 'overtime' | 'double_time';
  hours: number;
  rate: number;
  amount: number;
}

export interface WorkHoursResult {
  hours: number;
  lines: WorkHoursLine[];
  total: number;
}

const round = (value: number): number =>
  Math.round((value + Number.EPSILON) * 100) / 100;

const toNumber = (value: Numeric): number | null => {
  if (value === '' || value === null || value === undefined) return null;
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? number : null;
};

const toMinutes = (time: string): number => {
  const [hours, minutes] = time.split(':').map(Number);
  return hours * 60 + minutes;
};

/**
 * The hours between two times of the day, or null unless both are given.
 */
export function getWorkedHours(
  start?: string | null,
  end?: string | null,
): number | null {
  if (!start || !end || !TIME_PATTERN.test(start) || !TIME_PATTERN.test(end)) {
    return null;
  }
  const span = toMinutes(end) - toMinutes(start);
  return (span > 0 ? span : span + MINUTES_PER_DAY) / 60;
}

/**
 * The overtime and double time rates of a day, its own or worked out from the
 * day rate spread over the hours before overtime.
 */
export function getWorkRates(input: WorkHoursInput): {
  overtimeRate: number;
  doubleTimeRate: number;
} {
  const dayRate = toNumber(input.dayRate) ?? 0;
  const overtimeAfter = toNumber(input.overtimeAfter);
  const baseHour = overtimeAfter ? dayRate / overtimeAfter : 0;

  return {
    overtimeRate:
      toNumber(input.overtimeRate) ??
      round(baseHour * WORK_OVERTIME_MULTIPLIER),
    doubleTimeRate:
      toNumber(input.doubleTimeRate) ??
      round(baseHour * WORK_DOUBLE_TIME_MULTIPLIER),
  };
}

/**
 * Works out what a day's hours are billed at, or null until both times are
 * given. Without "overtime after" hours the day rate covers the whole day.
 */
export function calculateWorkHours(
  input: WorkHoursInput,
): WorkHoursResult | null {
  const hours = getWorkedHours(input.workStart, input.workEnd);
  if (hours === null) return null;

  const dayRate = toNumber(input.dayRate) ?? 0;
  const overtimeAfter = toNumber(input.overtimeAfter) || Infinity;
  const doubleTimeAfter = Math.max(
    toNumber(input.doubleTimeAfter) || Infinity,
    overtimeAfter,
  );
  const { overtimeRate, doubleTimeRate } = getWorkRates(input);

  const overtimeHours = Math.max(
    Math.min(hours, doubleTimeAfter) - overtimeAfter,
    0,
  );
  const doubleTimeHours = Math.max(hours - doubleTimeAfter, 0);

  const lines: WorkHoursLine[] = [
    {
      kind: 'day',
      hours: Math.min(hours, overtimeAfter),
      rate: dayRate,
      amount: round(dayRate),
    },
  ];
  if (overtimeHours > 0) {
    lines.push({
      kind: 'overtime',
      hours: overtimeHours,
      rate: overtimeRate,
      amount: round(overtimeHours * overtimeRate),
    });
  }
  if (doubleTimeHours > 0) {
    lines.push({
      kind: 'double_time',
      hours: doubleTimeHours,
      rate: doubleTimeRate,
      amount: round(doubleTimeHours * doubleTimeRate),
    });
  }
  return {
    hours,
    lines,
    total: round(lines.reduce((sum, line) => sum + line.amount, 0)),
  };
}

const formatHours = (hours: number): string =>
  `${round(hours)} ${round(hours) === 1 ? 'hour' : 'hours'}`;

const formatTime = (time: string): string => {
  const minutes = toMinutes(time);
  const hours = Math.floor(minutes / 60);
  const clock = `${hours % 12 || 12}:${String(minutes % 60).padStart(2, '0')}`;
  return `${clock} ${hours < 12 ? 'AM' : 'PM'}`;
};

/**
 * Formats the hours worked, like "6:00 AM – 2:00 AM (20 hours)". Empty unless
 * both times are given.
 */
export function formatWorkHours(
  start?: string | null,
  end?: string | null,
): string {
  const hours = getWorkedHours(start, end);
  if (hours === null) return '';

  return `${formatTime(start!)} – ${formatTime(end!)} (${formatHours(hours)})`;
}

/**
 * Formats how the hours are billed, one text per rate, like
 * "Overtime: 4 hours × $120.00 = $480.00".
 */
export function formatWorkRates(
  input: WorkHoursInput,
  formatMoney: (amount: number) => string,
): string[] {
  const result = calculateWorkHours(input);

  return (result?.lines ?? []).map((line) => {
    if (line.kind === 'day') {
      return `Day rate (${formatHours(line.hours)}): ${formatMoney(line.amount)}`;
    }
    const label = line.kind === 'overtime' ? 'Overtime' : 'Double time';
    return `${label}: ${formatHours(line.hours)} × ${formatMoney(line.rate)} = ${formatMoney(line.amount)}`;
  });
}
