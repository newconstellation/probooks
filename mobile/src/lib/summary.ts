import {
  getEntryAmount,
  roundMoney,
  type EntryLike,
  type JobRates,
} from "./labor.ts";

export interface JobSummary {
  hours: number;
  overtime: number;
  days: number;
  laborAmount: number;
  expensesAmount: number;
  total: number;
}

export const emptySummary = (): JobSummary => ({
  hours: 0,
  overtime: 0,
  days: 0,
  laborAmount: 0,
  expensesAmount: 0,
  total: 0,
});

/** Unbilled hours and receipts per job. */
export function summarizeJobs(
  jobs: Array<JobRates & { id: string; overtimeBillable?: boolean | number }>,
  entries: Array<EntryLike & { jobId: string }>,
  receipts: Array<{ jobId: string | null; amount: number }>,
): Map<string, JobSummary> {
  const byId = new Map(jobs.map((j) => [j.id, j]));
  const result = new Map<string, JobSummary>();
  const get = (id: string) => {
    if (!result.has(id)) result.set(id, emptySummary());
    return result.get(id)!;
  };
  for (const e of entries) {
    const job = byId.get(e.jobId);
    if (!job) continue;
    const s = get(e.jobId);
    if (e.entryType === "days") s.days += Number(e.quantity);
    else s.hours += Number(e.quantity);
    s.overtime += Number(e.overtimeHours || 0);
    s.laborAmount = roundMoney(
      s.laborAmount +
        getEntryAmount(e, { ...job, overtimeBillable: !!job.overtimeBillable }),
    );
  }
  for (const r of receipts) {
    if (!r.jobId || !byId.has(r.jobId)) continue;
    const s = get(r.jobId);
    s.expensesAmount = roundMoney(s.expensesAmount + Number(r.amount));
  }
  for (const s of result.values()) {
    s.total = roundMoney(s.laborAmount + s.expensesAmount);
  }
  return result;
}
