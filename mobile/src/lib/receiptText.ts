/**
 * Reads the total and date from a receipt's text (OCR of a photo or scan,
 * or the text inside a PDF from Uber, Amazon, an airline and so on).
 * Guesses only: the person checks them before saving.
 */

const AMOUNT =
  /(?:^|[^\d.,])\$?\s?(\d{1,3}(?:,\d{3})+\.\d{2}|\d+\.\d{2})(?![\d])/g;

/** Labels for the amount actually paid, strongest first. */
const TOTAL_LABELS: RegExp[] = [
  /\bgrand\s*total\b/i,
  /\b(total|amount)\s*(charged|paid)\b/i,
  /\border\s*total\b/i,
  /\b(total|balance|amount)\s*due\b/i,
  /\btotal\b/i,
];

/** Lines that say "total" but are not the total. */
const NOT_TOTAL =
  /\b(sub\s*-?\s*total|total\s*(tax|savings|saved|discount|items?|qty|quantity|before\s*tax|points|miles))\b|\bpre-?tax\b/i;

function amountsIn(line: string): number[] {
  const found: number[] = [];
  for (const match of line.matchAll(AMOUNT)) {
    const value = Number(match[1].replace(/,/g, ""));
    if (Number.isFinite(value) && value > 0) found.push(value);
  }
  return found;
}

/** The receipt's total, or null when none can be found. */
export function findTotal(lines: string[]): number | null {
  const clean = lines.map((l) => l.trim()).filter(Boolean);
  for (const label of TOTAL_LABELS) {
    let best: number | null = null;
    clean.forEach((line, i) => {
      if (!label.test(line) || NOT_TOTAL.test(line)) return;
      const here = amountsIn(line);
      if (here.length) {
        best = here[here.length - 1];
        return;
      }
      // The label and the amount can land on separate lines.
      const next = clean[i + 1] ? amountsIn(clean[i + 1]) : [];
      if (next.length) best = next[next.length - 1];
    });
    if (best !== null) return best;
  }
  // No label: the biggest amount on the receipt is usually the total.
  const all = clean.flatMap(amountsIn);
  return all.length ? Math.max(...all) : null;
}

const MONTHS: Record<string, number> = {
  jan: 1,
  feb: 2,
  mar: 3,
  apr: 4,
  may: 5,
  jun: 6,
  jul: 7,
  aug: 8,
  sep: 9,
  sept: 9,
  oct: 10,
  nov: 11,
  dec: 12,
};

const pad = (n: number) => String(n).padStart(2, "0");

function toISO(y: number, m: number, d: number, today: Date): string | null {
  if (y < 100) y += 2000;
  if (m < 1 || m > 12 || d < 1 || d > 31) return null;
  const date = new Date(Date.UTC(y, m - 1, d));
  if (date.getUTCMonth() !== m - 1) return null;
  const limitAhead = Date.UTC(
    today.getFullYear(),
    today.getMonth(),
    today.getDate() + 1,
  );
  const limitBack = Date.UTC(today.getFullYear() - 10, 0, 1);
  const t = date.getTime();
  if (t > limitAhead || t < limitBack) return null;
  return `${y}-${pad(m)}-${pad(d)}`;
}

/** The receipt's date as YYYY-MM-DD, or null. */
export function findDate(
  lines: string[],
  today: Date = new Date(),
): string | null {
  const patterns: [RegExp, (m: RegExpMatchArray) => string | null][] = [
    [
      /\b(20\d{2})-(\d{1,2})-(\d{1,2})(?!\d)/,
      (m) => toISO(+m[1], +m[2], +m[3], today),
    ],
    [
      /\b(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})\b/,
      (m) => toISO(+m[3], +m[1], +m[2], today),
    ],
    [
      /\b(jan|feb|mar|apr|may|jun|jul|aug|sept?|oct|nov|dec)[a-z]*\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})\b/i,
      (m) => toISO(+m[3], MONTHS[m[1].toLowerCase()], +m[2], today),
    ],
    [
      /\b(\d{1,2})\s+(jan|feb|mar|apr|may|jun|jul|aug|sept?|oct|nov|dec)[a-z]*\.?,?\s+(\d{4})\b/i,
      (m) => toISO(+m[3], MONTHS[m[2].toLowerCase()], +m[1], today),
    ],
  ];
  for (const line of lines) {
    for (const [pattern, read] of patterns) {
      const match = line.match(pattern);
      if (!match) continue;
      const iso = read(match);
      if (iso) return iso;
    }
  }
  return null;
}
