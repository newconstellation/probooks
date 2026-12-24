import { test, expect, type Page } from "@playwright/test";
import { faker } from "@faker-js/faker";
import { createCustomerViaApi, readApiAuth } from "./_api";
import {
  filterInvoicesByNumber,
  selectCustomer,
  waitForInvoiceForm,
  waitForInvoicesList,
} from "./_invoices";

const API_BASE = process.env.PLAYWRIGHT_TEST_API_URL || "http://localhost:3000";

/**
 * Saves invoice settings of the company.
 */
async function saveInvoiceSettings(settings: Record<string, unknown>) {
  const auth = readApiAuth();
  const res = await fetch(`${API_BASE}/api/settings`, {
    method: "PUT",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${auth.accessToken}`,
      "organization-id": auth.organizationId,
    },
    body: JSON.stringify({
      options: Object.entries(settings).map(([key, value]) => ({
        group: "sales_invoices",
        key,
        value,
      })),
    }),
  });
  expect(res.ok).toBeTruthy();
}

/**
 * Turns the company's simple service lines on or off.
 */
const setServiceLines = (value: boolean) =>
  saveInvoiceSettings({ service_lines: value });

/**
 * The html the invoice is printed from.
 */
async function getInvoiceHtml(invoiceId: number): Promise<string> {
  const auth = readApiAuth();
  const res = await fetch(`${API_BASE}/api/sale-invoices/${invoiceId}`, {
    headers: {
      accept: "application/json+html",
      authorization: `Bearer ${auth.accessToken}`,
      "organization-id": auth.organizationId,
    },
  });
  expect(res.ok).toBeTruthy();
  return res.text();
}

/**
 * Types an unknown service into the first line and saves it in the drawer.
 */
async function quickCreateService(page: Page, name: string) {
  const input = page.getByPlaceholder("Enter an item...").first();
  await input.click();
  await input.pressSequentially(name);
  await page.getByRole("menuitem", { name: `Create "${name}"` }).click();

  const drawer = page.locator(".bp4-drawer");
  await expect(drawer.locator('input[name="name"]')).toHaveValue(name, {
    timeout: 15_000,
  });
  await drawer.getByRole("button", { name: "Save", exact: true }).click();
  await expect(drawer).toBeHidden({ timeout: 15_000 });
}

test.describe("invoice service lines", () => {
  test.afterAll(() =>
    saveInvoiceSettings({ service_lines: false, payment_details: "" }),
  );

  test("should add a new service from the invoice line.", async ({ page }) => {
    await setServiceLines(false);
    const service = `Mix Engineer ${faker.string.alphanumeric(5)}`;

    await page.goto("/invoices/new");
    await waitForInvoiceForm(page, "New Invoice");
    await quickCreateService(page, service);

    // Only the line that asked for the service takes it.
    const items = page.getByPlaceholder("Enter an item...");
    await expect(items.first()).toHaveValue(service, { timeout: 15_000 });
    await expect(items.nth(1)).toHaveValue("");

    await expect(page.getByText("Product/Service")).toBeVisible();
    await expect(
      page.locator(".items-entries-table").getByText("Discount"),
    ).toBeVisible();
  });

  test("should save a dated service line without discount and tax rate.", async ({
    page,
  }) => {
    await setServiceLines(true);
    const service = `A1 Engineer ${faker.string.alphanumeric(5)}`;
    const customer = `E2E Client ${faker.string.alphanumeric(6)}`;
    await createCustomerViaApi(API_BASE, readApiAuth(), {
      displayName: customer,
    });

    await page.goto("/invoices/new");
    await waitForInvoiceForm(page, "New Invoice");

    const table = page.locator(".items-entries-table");
    await expect(table.getByText("Date", { exact: true })).toBeVisible();
    await expect(table.getByText("Service", { exact: true })).toBeVisible();
    await expect(table.getByText("Discount")).toHaveCount(0);
    await expect(table.getByText("Tax rate")).toHaveCount(0);

    await selectCustomer(page, customer);
    await quickCreateService(page, service);
    await expect(page.getByPlaceholder("Enter an item...").first()).toHaveValue(
      service,
      { timeout: 15_000 },
    );

    const date = table.locator(".bp4-date-input input, .td input").first();
    await date.click();
    await page
      .locator('.DayPicker-Day[aria-disabled="false"]', { hasText: /^15$/ })
      .click();
    await expect(date).toHaveValue(/15/);
    const pickedDate = await date.inputValue();

    const created = page.waitForResponse(
      (r) =>
        new URL(r.url()).pathname === "/api/sale-invoices" &&
        r.request().method() === "POST",
    );
    await page.getByRole("button", { name: "Save as Draft" }).click();
    const response = await created;
    expect(response.ok(), await response.text()).toBeTruthy();
    const [line] = response.request().postDataJSON().entries;
    expect(line.service_date).toMatch(/^\d{4}-\d{2}-15$/);

    // The date survives editing the invoice.
    const body = await response.json();
    await waitForInvoicesList(page);
    const row = await filterInvoicesByNumber(
      page,
      String(body.invoiceNo ?? body.invoice_no),
    );
    await row.click({ button: "right" });
    await page.getByRole("menuitem", { name: "Edit Invoice" }).click();
    await waitForInvoiceForm(page, "Edit Invoice");
    await expect(date).toHaveValue(pickedDate);
  });

  test("should bill a line by its hours with overtime and double time.", async ({
    page,
  }) => {
    await saveInvoiceSettings({
      service_lines: true,
      payment_details: "ACH Info\nRouting#: 000000000",
    });
    const service = `Systems Engineer ${faker.string.alphanumeric(5)}`;
    const customer = `E2E Client ${faker.string.alphanumeric(6)}`;
    await createCustomerViaApi(API_BASE, readApiAuth(), {
      displayName: customer,
    });

    await page.goto("/invoices/new");
    await waitForInvoiceForm(page, "New Invoice");
    await expect(page.getByText("Routing#: 000000000")).toBeVisible();
    await selectCustomer(page, customer);
    await quickCreateService(page, service);
    await expect(page.getByPlaceholder("Enter an item...").first()).toHaveValue(
      service,
      { timeout: 15_000 },
    );

    const table = page.locator(".items-entries-table");
    await page
      .getByLabel("Bill by hours worked")
      .first()
      .check({ force: true });
    await page.getByLabel("Day rate").fill("800");
    await page.getByLabel("Start", { exact: true }).fill("06:00");
    await page.getByLabel("End", { exact: true }).fill("02:00");
    await expect(
      page.getByText(/^Overtime: 4 hours × \D*120\.00 = \D*480\.00$/),
    ).toBeVisible();
    await expect(
      page.getByText(/^Double time: 6 hours × \D*160\.00 = \D*960\.00$/),
    ).toBeVisible();
    await page.getByRole("button", { name: "Done" }).click();

    const hours = table.getByText("6:00 AM – 2:00 AM (20 hours)");
    await expect(hours).toBeVisible();
    await expect(table.getByText("2,240.00")).toBeVisible();

    const created = page.waitForResponse(
      (r) =>
        new URL(r.url()).pathname === "/api/sale-invoices" &&
        r.request().method() === "POST",
    );
    await page.getByRole("button", { name: "Save as Draft" }).click();
    const response = await created;
    expect(response.ok(), await response.text()).toBeTruthy();
    const [line] = response.request().postDataJSON().entries;
    expect(line).toMatchObject({
      work_start: "06:00",
      work_end: "02:00",
      day_rate: 800,
      overtime_after: 10,
      double_time_after: 14,
      rate: 2240,
      quantity: 1,
    });

    const body = await response.json();
    const html = await getInvoiceHtml(body.id);
    expect(html).toContain("6:00 AM – 2:00 AM (20 hours)");
    expect(html).toMatch(/Double time: 6 hours × \D+160\.00 = \D*960\.00/);
    expect(html).toContain("Routing#: 000000000");

    // The hours survive editing the invoice, and give the day rate back.
    await waitForInvoicesList(page);
    const row = await filterInvoicesByNumber(
      page,
      String(body.invoiceNo ?? body.invoice_no),
    );
    await row.click({ button: "right" });
    await page.getByRole("menuitem", { name: "Edit Invoice" }).click();
    await waitForInvoiceForm(page, "Edit Invoice");
    await expect(hours).toBeVisible();
    await page
      .getByLabel("Bill by hours worked")
      .first()
      .uncheck({ force: true });
    await expect(table.getByText("800.00")).toBeVisible();
  });
});
