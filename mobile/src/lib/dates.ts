/** Dates are stored as local calendar days, "YYYY-MM-DD". */

const pad = (n: number) => String(n).padStart(2, "0");

export function toISODate(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function todayISO(): string {
  return toISODate(new Date());
}

export function fromISODate(value: string): Date {
  const [y, m, d] = value.slice(0, 10).split("-").map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** "Mon, Dec 8" (with the year when it is not this year). */
export function formatDay(value: string | null | undefined): string {
  if (!value) return "";
  const date = fromISODate(value);
  const base = `${DAYS[date.getDay()]}, ${MONTHS[date.getMonth()]} ${date.getDate()}`;
  return date.getFullYear() === new Date().getFullYear()
    ? base
    : `${base}, ${date.getFullYear()}`;
}

/** "Dec 8, 2026" */
export function formatShortDate(value: string | null | undefined): string {
  if (!value) return "";
  const date = fromISODate(value);
  return `${MONTHS[date.getMonth()]} ${date.getDate()}, ${date.getFullYear()}`;
}

/** The Monday that starts the week of the given day. */
export function startOfWeek(value: string): string {
  const date = fromISODate(value);
  const offset = (date.getDay() + 6) % 7;
  date.setDate(date.getDate() - offset);
  return toISODate(date);
}

export function addDays(value: string, days: number): string {
  const date = fromISODate(value);
  date.setDate(date.getDate() + days);
  return toISODate(date);
}

/** "just now", "5 min ago", "3 hr ago", "Dec 8, 2026" */
export function formatAgo(
  iso: string | null | undefined,
  now = Date.now(),
): string {
  if (!iso) return "never";
  const then = new Date(iso).getTime();
  const minutes = Math.round((now - then) / 60000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} hr ago`;
  return formatShortDate(toISODate(new Date(then)));
}
