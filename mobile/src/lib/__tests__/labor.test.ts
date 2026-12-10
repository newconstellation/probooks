import { test } from "node:test";
import assert from "node:assert/strict";
import {
  describeEntry,
  formatElapsed,
  getEntryAmount,
  getJobOvertimeRate,
  hoursBetween,
  splitOvertime,
} from "../labor.ts";
import { planBilling } from "../billing.ts";
import { summarizeJobs } from "../summary.ts";
import { parseAmount, parseOptionalNumber } from "../money.ts";
import { getTagCategory } from "../receiptTags.ts";
import { startOfWeek, addDays } from "../dates.ts";

const job = {
  hourlyRate: 80,
  dayRate: 600,
  overtimeBillable: true,
  overtimeRate: null,
};

test("overtime defaults to 1.5x the hourly rate, and 0 when not billed", () => {
  assert.equal(getJobOvertimeRate(job), 120);
  assert.equal(getJobOvertimeRate({ ...job, overtimeRate: 100 }), 100);
  assert.equal(getJobOvertimeRate({ ...job, overtimeBillable: false }), 0);
});

test("entry amounts match the server rules", () => {
  assert.equal(
    getEntryAmount({ entryType: "hours", quantity: 8, overtimeHours: 2 }, job),
    880,
  );
  assert.equal(
    getEntryAmount({ entryType: "days", quantity: 2, overtimeHours: 3 }, job),
    1200,
  );
  assert.equal(
    getEntryAmount(
      {
        entryType: "hours",
        quantity: 1,
        rate: 50,
        overtimeHours: 1,
        overtimeRate: 70,
      },
      job,
    ),
    120,
  );
});

test("timer hours split into regular and overtime past the threshold", () => {
  assert.deepEqual(splitOvertime(10.4, true), { regular: 8, overtime: 2.5 });
  assert.deepEqual(splitOvertime(10.4, false), { regular: 10.5, overtime: 0 });
  assert.deepEqual(splitOvertime(11, true, 10), { regular: 10, overtime: 1 });
  assert.equal(hoursBetween(0, 95 * 60 * 1000), 1.5);
  assert.equal(formatElapsed(3_725_000), "1:02:05");
});

test("describes entries in plain words", () => {
  assert.equal(
    describeEntry({ entryType: "hours", quantity: 8, overtimeHours: 2.5 }),
    "8 hrs + 2.5 OT",
  );
  assert.equal(describeEntry({ entryType: "days", quantity: 1 }), "1 day");
});

test("billing groups sent hours per job and invoice", () => {
  const groups = planBilling([
    {
      id: "a",
      jobServerId: 1,
      serverId: 11,
      billTo: "new",
      invoiceServerId: null,
    },
    {
      id: "b",
      jobServerId: 1,
      serverId: 12,
      billTo: "new",
      invoiceServerId: null,
    },
    {
      id: "c",
      jobServerId: 1,
      serverId: 13,
      billTo: "55",
      invoiceServerId: null,
    },
    {
      id: "d",
      jobServerId: 2,
      serverId: 14,
      billTo: "new",
      invoiceServerId: null,
    },
    {
      id: "e",
      jobServerId: 2,
      serverId: null,
      billTo: "new",
      invoiceServerId: null,
    },
    {
      id: "f",
      jobServerId: 2,
      serverId: 15,
      billTo: "new",
      invoiceServerId: 9,
    },
    {
      id: "g",
      jobServerId: 2,
      serverId: 16,
      billTo: "",
      invoiceServerId: null,
    },
  ]);
  assert.deepEqual(groups, [
    {
      jobServerId: 1,
      invoiceId: null,
      entryIds: ["a", "b"],
      laborEntryIds: [11, 12],
    },
    { jobServerId: 1, invoiceId: 55, entryIds: ["c"], laborEntryIds: [13] },
    { jobServerId: 2, invoiceId: null, entryIds: ["d"], laborEntryIds: [14] },
  ]);
});

test("job summaries add labor and receipts", () => {
  const s = summarizeJobs(
    [{ id: "j", ...job }],
    [
      { jobId: "j", entryType: "hours", quantity: 8, overtimeHours: 1 },
      { jobId: "j", entryType: "days", quantity: 1 },
      { jobId: "x", entryType: "days", quantity: 1 },
    ],
    [{ jobId: "j", amount: 25.5 }],
  ).get("j");
  assert.deepEqual(s, {
    hours: 8,
    overtime: 1,
    doubleTime: 0,
    days: 1,
    weeks: 0,
    perDiemDays: 0,
    laborAmount: 1360,
    expensesAmount: 25.5,
    total: 1385.5,
  });
});

test("amount parsing", () => {
  assert.equal(parseAmount("$1,234.50"), 1234.5);
  assert.equal(parseAmount("0"), null);
  assert.equal(parseOptionalNumber(""), null);
  assert.ok(Number.isNaN(parseOptionalNumber("abc")));
});

test("quick tags pick a matching account or a new one", () => {
  const cats = [
    { serverId: 1, name: "Travel Expense", accountType: "expense" },
    { serverId: 2, name: "Meals", accountType: "expense" },
  ];
  assert.deepEqual(getTagCategory("rideshare", cats), {
    accountId: 1,
    newName: null,
  });
  assert.deepEqual(getTagCategory("meals", cats), {
    accountId: 2,
    newName: null,
  });
  assert.deepEqual(getTagCategory("parking", cats), {
    accountId: null,
    newName: "Parking & Tolls",
  });
  assert.equal(getTagCategory("other", cats), null);
});

test("weeks start on Monday", () => {
  assert.equal(startOfWeek("2026-12-10"), "2026-12-07");
  assert.equal(startOfWeek("2026-12-07"), "2026-12-07");
  assert.equal(addDays("2026-12-31", 1), "2027-01-01");
});

test("splitHours puts time past the thresholds into overtime and double time", async () => {
  const { splitHours } = await import("../labor.ts");
  assert.deepEqual(splitHours(14, true, 8, 12), {
    regular: 8,
    overtime: 4,
    doubleTime: 2,
  });
  assert.deepEqual(splitHours(14, true, 8, 0), {
    regular: 8,
    overtime: 6,
    doubleTime: 0,
  });
  assert.deepEqual(splitHours(14, false, 8, 12), {
    regular: 14,
    overtime: 0,
    doubleTime: 0,
  });
});

test("week entries, double time and per diem bill at the job's rates", async () => {
  const { getEntryAmount, hoursBetweenTimes, describeEntry } =
    await import("../labor.ts");
  const rates = {
    hourlyRate: 80,
    weekRate: 3000,
    perDiemRate: 60,
    overtimeBillable: true,
  };
  assert.equal(
    getEntryAmount({ entryType: "weeks", quantity: 1, perDiemDays: 5 }, rates),
    3300,
  );
  assert.equal(
    getEntryAmount(
      { entryType: "hours", quantity: 8, overtimeHours: 4, doubleTimeHours: 2 },
      rates,
    ),
    640 + 480 + 320,
  );
  assert.equal(hoursBetweenTimes("22:00", "02:30"), 4.5);
  assert.equal(
    describeEntry({
      entryType: "hours",
      quantity: 8,
      overtimeHours: 4,
      doubleTimeHours: 2,
      perDiemDays: 1,
    }),
    "8 hrs + 4 OT + 2 DT + per diem",
  );
});
