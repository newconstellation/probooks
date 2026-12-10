/**
 * Quick answers for "what was this receipt for?". Same tags and tax rules as
 * the ProBooks web Snap receipt page
 * (packages/webapp/src/containers/ReceiptCapture/utils.ts).
 */

export type TaxTreatment = "deductible" | "meals_50" | "personal";

export type ReceiptTag =
  | "meals"
  | "baggage"
  | "airfare"
  | "lodging"
  | "parking"
  | "rideshare"
  | "fuel"
  | "office_supplies"
  | "phone_internet"
  | "shipping"
  | "personal"
  | "other";

export interface ReceiptTagOption {
  value: ReceiptTag;
  label: string;
  /** Ionicons glyph name. */
  icon: string;
  taxTreatment: TaxTreatment;
  /** Expense account the tag files into; created the first time if missing. */
  accountName?: string;
  /** Matches an existing expense account to use instead of creating one. */
  accountMatch?: RegExp;
}

export const RECEIPT_TAG_OPTIONS: ReceiptTagOption[] = [
  {
    value: "meals",
    label: "Meal (50%)",
    icon: "restaurant-outline",
    taxTreatment: "meals_50",
    accountName: "Meals",
    accountMatch: /meal|dining|entertainment/i,
  },
  {
    value: "rideshare",
    label: "Uber / Lyft / Taxi",
    icon: "car-outline",
    taxTreatment: "deductible",
    accountName: "Travel",
    accountMatch: /travel/i,
  },
  {
    value: "parking",
    label: "Parking & tolls",
    icon: "speedometer-outline",
    taxTreatment: "deductible",
    accountName: "Parking & Tolls",
    accountMatch: /parking|toll/i,
  },
  {
    value: "baggage",
    label: "Baggage fee",
    icon: "briefcase-outline",
    taxTreatment: "deductible",
    accountName: "Travel",
    accountMatch: /travel/i,
  },
  {
    value: "airfare",
    label: "Airfare",
    icon: "airplane-outline",
    taxTreatment: "deductible",
    accountName: "Travel",
    accountMatch: /travel/i,
  },
  {
    value: "lodging",
    label: "Hotel",
    icon: "bed-outline",
    taxTreatment: "deductible",
    accountName: "Travel",
    accountMatch: /travel|lodging|hotel/i,
  },
  {
    value: "fuel",
    label: "Gas / fuel",
    icon: "flame-outline",
    taxTreatment: "deductible",
    accountName: "Car & Truck",
    accountMatch: /car|truck|vehicle|auto|fuel|gas/i,
  },
  {
    value: "office_supplies",
    label: "Office supplies",
    icon: "attach-outline",
    taxTreatment: "deductible",
    accountName: "Office Supplies",
    accountMatch: /office/i,
  },
  {
    value: "phone_internet",
    label: "Phone & internet",
    icon: "phone-portrait-outline",
    taxTreatment: "deductible",
    accountName: "Phone & Internet",
    accountMatch: /phone|internet|telephone|utilit/i,
  },
  {
    value: "shipping",
    label: "Shipping & postage",
    icon: "cube-outline",
    taxTreatment: "deductible",
    accountName: "Shipping & Postage",
    accountMatch: /shipping|postage|freight/i,
  },
  {
    value: "personal",
    label: "Personal",
    icon: "person-outline",
    taxTreatment: "personal",
  },
  {
    value: "other",
    label: "Other deductible",
    icon: "checkmark-circle-outline",
    taxTreatment: "deductible",
  },
];

export function getReceiptTagOption(value?: string | null) {
  return RECEIPT_TAG_OPTIONS.find((o) => o.value === value);
}

export interface CategoryAccount {
  serverId: number;
  name: string;
  accountType: string;
}

export const CATEGORY_ACCOUNT_TYPES = [
  "expense",
  "other-expense",
  "cost-of-goods-sold",
];
export const PAID_FROM_ACCOUNT_TYPES = ["bank", "credit-card", "cash"];

/**
 * The category a quick tag files into: an existing expense account that
 * matches, or the name of one to create on the first sync. Tags without a
 * category ("Personal", "Other deductible") keep the current pick.
 */
export function getTagCategory(
  tagValue: string,
  categories: CategoryAccount[],
): { accountId: number | null; newName: string | null } | null {
  const tag = getReceiptTagOption(tagValue);
  if (!tag?.accountName) return null;
  const exact = categories.find(
    (a) => a.name.toLowerCase() === tag.accountName!.toLowerCase(),
  );
  const match = exact || categories.find((a) => tag.accountMatch?.test(a.name));
  return match
    ? { accountId: match.serverId, newName: null }
    : { accountId: null, newName: tag.accountName };
}
