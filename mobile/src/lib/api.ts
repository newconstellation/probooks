import { File, UploadType } from "expo-file-system";

/**
 * A thin client for the ProBooks server API (the same one the web app uses).
 */

export const DEFAULT_SERVER_URL = "https://probook.jeremymilleraudio.com";

/** The server answered with an error. */
export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public type?: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

/** The server could not be reached. */
export class OfflineError extends Error {
  constructor(message = "ProBooks could not be reached.") {
    super(message);
    this.name = "OfflineError";
  }
}

export interface SigninResult {
  accessToken?: string;
  organizationId?: string;
  twoFactorRequired?: boolean;
  twoFactorSetupRequired?: boolean;
  challengeToken?: string;
}

export interface ServerWorkspace {
  organizationId: string;
  metadata?: { name?: string; baseCurrency?: string } | null;
  name?: string;
  baseCurrency?: string;
  isReady?: boolean;
}

export interface ServerAccount {
  id: number;
  name: string;
  accountType: string;
  active?: boolean | number;
}

export interface ServerCustomer {
  id: number;
  displayName: string;
  active?: boolean | number;
}

export interface ServerJob {
  id: number;
  name: string;
  clientId: number;
  clientName?: string;
  status: "active" | "completed";
  hourlyRate: number | null;
  dayRate: number | null;
  overtimeBillable: boolean;
  overtimeRate: number | null;
  weekRate?: number | null;
  perDiemRate?: number | null;
  doubleTimeRate?: number | null;
  notes?: string | null;
}

export interface ServerLaborEntry {
  id: number;
  projectId: number;
  date: string;
  entryType: "hours" | "days" | "weeks";
  quantity: number | string;
  overtimeHours: number | string;
  rate: number | string;
  overtimeRate: number | string;
  doubleTimeHours?: number | string | null;
  doubleTimeRate?: number | string | null;
  perDiemDays?: number | string | null;
  perDiemRate?: number | string | null;
  description?: string | null;
  invoiceId?: number | null;
  clientRef?: string | null;
}

export interface ServerInvoice {
  id: number;
  invoiceNo?: string | null;
  customerId: number;
  customer?: { displayName?: string } | null;
  invoiceDate?: string | null;
  dueDate?: string | null;
  total?: number | string | null;
  totalAmount?: number | string | null;
  dueAmount?: number | string | null;
  isDelivered?: boolean;
  isFullyPaid?: boolean;
  isWrittenoff?: boolean;
  entries?: Array<{
    description?: string | null;
    quantity: number | string;
    rate: number | string;
    amount?: number | string;
    total?: number | string;
    item?: { name?: string } | null;
  }>;
}

type Query = Record<string, string | number | boolean | undefined>;

const toCamel = (key: string) =>
  key.replace(/[_-]+([a-z0-9])/gi, (_, c: string) => c.toUpperCase());

/** The server answers in snake_case; the app reads camelCase. */
export function camelizeKeys<T>(value: T): T {
  if (Array.isArray(value)) return value.map(camelizeKeys) as T;
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>).map(([k, v]) => [
        toCamel(k),
        camelizeKeys(v),
      ]),
    ) as T;
  }
  return value;
}

/** Turns any JSON shape the server lists with into an array. */
function asList<T>(body: unknown, ...keys: string[]): T[] {
  if (Array.isArray(body)) return body as T[];
  const obj = (body || {}) as Record<string, unknown>;
  for (const key of ["data", ...keys]) {
    if (Array.isArray(obj[key])) return obj[key] as T[];
  }
  return [];
}

export class ProBooksApi {
  constructor(
    public serverUrl: string,
    public token: string | null = null,
    public organizationId: string | null = null,
  ) {
    this.serverUrl = serverUrl.replace(/\/+$/, "");
  }

  forBusiness(organizationId: string) {
    return new ProBooksApi(this.serverUrl, this.token, organizationId);
  }

  private headers(json = true): Record<string, string> {
    const headers: Record<string, string> = { Accept: "application/json" };
    if (json) headers["Content-Type"] = "application/json";
    if (this.token) headers.Authorization = `Bearer ${this.token}`;
    if (this.organizationId) headers["organization-id"] = this.organizationId;
    return headers;
  }

  async request<T>(
    method: string,
    path: string,
    body?: unknown,
    query?: Query,
  ): Promise<T> {
    const qs = query
      ? "?" +
        Object.entries(query)
          .filter(([, v]) => v !== undefined)
          .map(
            ([k, v]) =>
              `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`,
          )
          .join("&")
      : "";
    let response: Response;
    try {
      response = await fetch(`${this.serverUrl}/api${path}${qs}`, {
        method,
        headers: this.headers(),
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    } catch {
      throw new OfflineError();
    }
    const text = await response.text();
    let data: unknown = null;
    try {
      data = text ? camelizeKeys(JSON.parse(text)) : null;
    } catch {
      data = text;
    }
    if (!response.ok) {
      throw toApiError(response.status, data);
    }
    return data as T;
  }

  // ---- Sign in ----

  signin(email: string, password: string) {
    return this.request<SigninResult>("POST", "/auth/signin", {
      email,
      password,
      rememberMe: true,
    });
  }

  signinTwoFactor(challengeToken: string, code: string) {
    return this.request<SigninResult>("POST", "/auth/signin/2fa", {
      challengeToken,
      code,
    });
  }

  async workspaces(): Promise<ServerWorkspace[]> {
    return asList(await this.request("GET", "/workspaces"));
  }

  // ---- Reference data ----

  async accounts(): Promise<ServerAccount[]> {
    return asList(await this.request("GET", "/accounts"), "accounts");
  }

  async customers(): Promise<ServerCustomer[]> {
    const all: ServerCustomer[] = [];
    for (let page = 1; page <= 20; page++) {
      const body = await this.request<unknown>("GET", "/customers", undefined, {
        page,
        pageSize: 200,
      });
      const list = asList<ServerCustomer>(body, "customers");
      all.push(...list);
      if (list.length < 200) break;
    }
    return all;
  }

  async jobs(): Promise<ServerJob[]> {
    return asList(await this.request("GET", "/jobs"));
  }

  async laborEntries(jobId: number): Promise<ServerLaborEntry[]> {
    return asList(await this.request("GET", `/jobs/${jobId}/labor`));
  }

  async invoices(): Promise<ServerInvoice[]> {
    const body = await this.request<unknown>(
      "GET",
      "/sale-invoices",
      undefined,
      {
        page: 1,
        pageSize: 200,
      },
    );
    return asList(body, "sales_invoices", "salesInvoices");
  }

  invoice(id: number) {
    return this.request<ServerInvoice | { data?: ServerInvoice }>(
      "GET",
      `/sale-invoices/${id}`,
    ).then((body) =>
      body && "data" in body && body.data ? body.data : (body as ServerInvoice),
    );
  }

  /** The business's invoice numbering: prefix, next number, automatic or not. */
  async invoiceNumbering(): Promise<InvoiceNumbering> {
    const body = await this.request<unknown>("GET", "/settings");
    const list = (
      Array.isArray(body)
        ? body
        : ((body as { settings?: unknown[] })?.settings ?? [])
    ) as Array<{ key: string; group: string; value: unknown }>;
    const get = (key: string) =>
      list.find((s) => s.group === "sales_invoices" && s.key === key)?.value;
    const auto = get("auto_increment");
    return {
      prefix: String(get("number_prefix") ?? ""),
      nextNumber: String(get("next_number") ?? ""),
      autoIncrement: !(
        auto === false ||
        auto === 0 ||
        auto === "0" ||
        auto === "false"
      ),
    };
  }

  saveInvoiceNumbering(numbering: InvoiceNumbering) {
    const group = "sales_invoices";
    return this.request("PUT", "/settings", {
      options: [
        { group, key: "number_prefix", value: numbering.prefix },
        { group, key: "next_number", value: numbering.nextNumber },
        {
          group,
          key: "auto_increment",
          value: numbering.autoIncrement ? "1" : "0",
        },
      ],
    });
  }

  editInvoiceDetails(
    id: number,
    details: { invoiceNo?: string; invoiceDate?: string; dueDate?: string },
  ) {
    return this.request<{ invoiceId: number }>(
      "PUT",
      `/jobs/invoices/${id}/details`,
      details,
    );
  }

  deleteInvoice(id: number) {
    return this.request("DELETE", `/sale-invoices/${id}`);
  }

  // ---- Writes ----

  createCustomer(displayName: string, currencyCode: string) {
    return this.request<{ id: number }>("POST", "/customers", {
      customerType: "business",
      displayName,
      currencyCode,
      active: true,
    });
  }

  createJob(job: {
    name: string;
    clientId: number;
    hourlyRate: number | null;
    dayRate: number | null;
    overtimeBillable: boolean;
    overtimeRate: number | null;
    weekRate: number | null;
    perDiemRate: number | null;
    doubleTimeRate: number | null;
    notes?: string | null;
  }) {
    return this.request<ServerJob>("POST", "/jobs", job);
  }

  editJob(id: number, job: Parameters<ProBooksApi["createJob"]>[0]) {
    return this.request<ServerJob>("PUT", `/jobs/${id}`, job);
  }

  createLaborEntry(
    jobId: number,
    entry: LaborEntryBody & { clientRef: string },
  ) {
    return this.request<ServerLaborEntry>(
      "POST",
      `/jobs/${jobId}/labor`,
      entry,
    );
  }

  editLaborEntry(entryId: number, entry: LaborEntryBody) {
    return this.request<ServerLaborEntry>(
      "PUT",
      `/jobs/labor/${entryId}`,
      entry,
    );
  }

  deleteLaborEntry(entryId: number) {
    return this.request("DELETE", `/jobs/labor/${entryId}`);
  }

  invoiceJob(
    jobId: number,
    options: {
      invoiceId?: number;
      laborEntryIds?: number[];
      expenseIds?: number[];
    },
  ) {
    return this.request<{ invoiceId: number }>(
      "POST",
      `/jobs/${jobId}/invoice`,
      options,
    );
  }

  createAccount(name: string, accountType = "expense") {
    return this.request<{ id: number }>("POST", "/accounts", {
      name,
      accountType,
    });
  }

  createExpense(expense: Record<string, unknown>) {
    return this.request<{ id: number }>("POST", "/expenses", expense);
  }

  /** Uploads a receipt photo; returns the file key to attach. */
  async uploadAttachment(fileUri: string): Promise<string> {
    const file = new File(fileUri);
    let result;
    try {
      result = await file.upload(`${this.serverUrl}/api/attachments`, {
        httpMethod: "POST",
        uploadType: UploadType.MULTIPART,
        fieldName: "file",
        mimeType: /\.pdf$/i.test(fileUri) ? "application/pdf" : "image/jpeg",
        headers: this.headers(false),
        parameters: { internalKey: String(Date.now()) },
      });
    } catch {
      throw new OfflineError();
    }
    let body: unknown = null;
    try {
      body = result.body ? camelizeKeys(JSON.parse(result.body)) : null;
    } catch {
      body = result.body;
    }
    if (result.status < 200 || result.status >= 300) {
      throw toApiError(result.status, body);
    }
    const key =
      (body as { key?: string })?.key ||
      (body as { data?: { key?: string } })?.data?.key;
    if (!key)
      throw new ApiError(result.status, "The photo upload returned no file.");
    return key;
  }
}

export interface InvoiceNumbering {
  prefix: string;
  nextNumber: string;
  autoIncrement: boolean;
}

export interface LaborEntryBody {
  date: string;
  entryType: "hours" | "days" | "weeks";
  quantity: number;
  overtimeHours?: number;
  rate?: number;
  overtimeRate?: number;
  doubleTimeHours?: number;
  doubleTimeRate?: number;
  perDiemDays?: number;
  perDiemRate?: number;
  description?: string | null;
}

/** Reads the server's error body into one readable message. */
/** Readable words for server errors that come without a message. */
const ERROR_MESSAGES: Record<string, string> = {
  INVOICE_NUMBER_NOT_UNIQUE: "Another invoice already has that number.",
  SALE_INVOICE_NO_NOT_UNIQUE: "Another invoice already has that number.",
  INVOICE_HAS_ASSOCIATED_PAYMENT_ENTRIES:
    "This invoice has payments, so it can't be deleted.",
  INVOICE_AMOUNT_SMALLER_THAN_PAYMENT_AMOUNT:
    "The invoice would come to less than what's already been paid on it.",
};

export function toApiError(status: number, data: unknown): ApiError {
  const body = (data || {}) as {
    message?: string | string[];
    errors?: Array<{ message?: string | null; type?: string }>;
    error?: string;
  };
  const first = body.errors?.[0];
  const message =
    first?.message ||
    (first?.type ? ERROR_MESSAGES[first.type] : undefined) ||
    (Array.isArray(body.message) ? body.message.join(", ") : body.message) ||
    body.error ||
    (status === 401 ? "Please sign in again." : `ProBooks answered ${status}.`);
  return new ApiError(status, message, first?.type);
}
