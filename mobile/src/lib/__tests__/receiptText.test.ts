import { test } from "node:test";
import assert from "node:assert/strict";
import { findDate, findTotal } from "../receiptText.ts";

const today = new Date(2026, 11, 10);

test("findTotal reads the labeled total, not the subtotal or tax", () => {
  const lines = [
    "JOE'S HARDWARE",
    "2x4 stud 8ft      3 @ 4.98   14.94",
    "Subtotal          $41.50",
    "Tax                 3.70",
    "TOTAL             $45.20",
    "VISA ****1234     $45.20",
  ];
  assert.equal(findTotal(lines), 45.2);
});

test("findTotal prefers grand total and handles label on its own line", () => {
  assert.equal(
    findTotal([
      "Item(s) Subtotal: $112.97",
      "Total before tax: $112.97",
      "Estimated tax to be collected: $9.04",
      "Grand Total:",
      "$122.01",
    ]),
    122.01,
  );
  assert.equal(
    findTotal(["Thanks for riding", "Total", "$23.45", "Trip fare 19.10"]),
    23.45,
  );
});

test("findTotal handles thousands and falls back to the biggest amount", () => {
  assert.equal(findTotal(["Amount charged: $1,234.50"]), 1234.5);
  assert.equal(findTotal(["Checked bag 35.00", "Card fee 1.05"]), 35);
  assert.equal(findTotal(["no numbers here"]), null);
});

test("findDate reads common receipt date formats", () => {
  assert.equal(findDate(["12/07/2026 14:31"], today), "2026-12-07");
  assert.equal(findDate(["Date: 11/3/26"], today), "2026-11-03");
  assert.equal(
    findDate(["Order placed December 2, 2026"], today),
    "2026-12-02",
  );
  assert.equal(findDate(["Trip on Nov 28, 2026"], today), "2026-11-28");
  assert.equal(findDate(["Issued 4 Oct 2026"], today), "2026-10-04");
  assert.equal(findDate(["2026-12-01T10:00"], today), "2026-12-01");
});

test("findDate skips impossible and future dates", () => {
  assert.equal(findDate(["Ref 13/45/2026"], today), null);
  assert.equal(findDate(["Expires 01/2030 05/05/2031"], today), null);
  assert.equal(
    findDate(["Exp 05/05/2031", "Sold 12/09/2026"], today),
    "2026-12-09",
  );
});
