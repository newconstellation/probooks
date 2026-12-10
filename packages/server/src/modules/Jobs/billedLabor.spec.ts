import { LaborEntryType } from './constants';
import { replaceLaborLines } from './JobInvoicing.service';
import {
  buildInvoiceLaborLinesByJob,
  buildLaborInvoiceLines,
  isGeneratedLaborLine,
} from './utils';

const LABOR = 7;

describe('isGeneratedLaborLine', () => {
  it('spots lines built from logged labor', () => {
    const lines = buildLaborInvoiceLines([
      {
        date: '2026-11-03',
        entryType: LaborEntryType.Hours,
        quantity: 8,
        rate: 85,
        overtimeHours: 2,
        overtimeRate: 127.5,
        doubleTimeHours: 1,
        doubleTimeRate: 170,
        perDiemDays: 1,
        perDiemRate: 60,
      },
      {
        date: '2026-11-04',
        entryType: LaborEntryType.Days,
        quantity: 1,
        rate: 650,
      },
      {
        date: '2026-11-10',
        entryType: LaborEntryType.Weeks,
        quantity: 1.5,
        rate: 3000,
      },
    ]);
    expect(lines).toHaveLength(6);
    lines.forEach((line) =>
      expect(isGeneratedLaborLine(line.description)).toBe(true),
    );
  });

  it('leaves lines typed by hand alone', () => {
    expect(isGeneratedLaborLine('Labor')).toBe(false);
    expect(isGeneratedLaborLine('Labor for the show')).toBe(false);
    expect(
      isGeneratedLaborLine('Reimbursable expense: Uber (Nov 3, 2026)'),
    ).toBe(false);
    expect(isGeneratedLaborLine(null)).toBe(false);
  });
});

describe('buildInvoiceLaborLinesByJob', () => {
  it('keeps each job together and uses the corrected date', () => {
    const lines = buildInvoiceLaborLinesByJob([
      {
        projectId: 2,
        date: '2026-11-05',
        entryType: 'hours',
        quantity: 8,
        rate: 85,
      },
      {
        projectId: 1,
        date: '2026-11-06',
        entryType: 'days',
        quantity: 1,
        rate: 600,
      },
      {
        projectId: 2,
        date: '2026-11-07',
        entryType: 'hours',
        quantity: 4,
        rate: 85,
      },
    ]);
    expect(lines.map((l) => l.description)).toEqual([
      'Labor, 12 hours (Nov 5 – Nov 7, 2026)',
      'Labor, 1 day (Nov 6, 2026)',
    ]);
  });
});

describe('replaceLaborLines', () => {
  const line = (itemId: number, description: string, rate = 10) => ({
    itemId,
    rate,
    quantity: 1,
    description,
  });

  it('swaps the old labor lines in place and keeps everything else', () => {
    const current = [
      line(3, 'Gear rental'),
      line(LABOR, 'Labor, 8 hours (Nov 3, 2026)', 85),
      line(LABOR, 'Overtime, 2 hours (Nov 3, 2026)', 127.5),
      line(9, 'Reimbursable expense: Parking (Nov 3, 2026)'),
      line(LABOR, 'Labor (flat fee)', 500),
    ];
    const fresh = [line(LABOR, 'Labor, 8 hours (Nov 4, 2026)', 85)];
    expect(replaceLaborLines(current, LABOR, fresh)).toEqual([
      line(3, 'Gear rental'),
      line(LABOR, 'Labor, 8 hours (Nov 4, 2026)', 85),
      line(9, 'Reimbursable expense: Parking (Nov 3, 2026)'),
      line(LABOR, 'Labor (flat fee)', 500),
    ]);
  });

  it('adds labor at the end when the invoice had none', () => {
    const fresh = [line(LABOR, 'Labor, 1 day (Nov 4, 2026)', 600)];
    expect(replaceLaborLines([line(3, 'Gear')], LABOR, fresh)).toEqual([
      line(3, 'Gear'),
      ...fresh,
    ]);
  });
});
