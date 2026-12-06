import { AccountsData } from './accounts';

/**
 * ProBooks: a "Personal" company tracks home finances instead of a business.
 * It is marked by the organization's `industry` metadata being this value.
 */
export const PERSONAL_INDUSTRY = 'Personal';

export const isPersonalOrganization = (metadata?: { industry?: string }) =>
  (metadata?.industry || '').trim().toLowerCase() ===
  PERSONAL_INDUSTRY.toLowerCase();

/**
 * Friendlier names for the system accounts a personal company keeps.
 * The slugs stay the same, because the app finds these accounts by slug.
 */
const PersonalRenames: Record<string, { name: string; description?: string }> =
  {
    'bank-account': {
      name: 'Checking Account',
      description: 'Your main checking account.',
    },
    'petty-cash': {
      name: 'Cash on Hand',
      description: 'Cash in your wallet or at home.',
    },
    'owner-equity': {
      name: 'Net Worth',
      description: 'What you own minus what you owe.',
    },
    'opening-balance-equity': {
      name: 'Opening Balances',
      description: 'Balances you had on the day you started tracking.',
    },
    drawings: { name: 'Personal Drawings' },
    'other-income': { name: 'Other Money In' },
  };

/**
 * Non-predefined accounts the app still looks up by slug.
 */
const PersonalKeepSlugs = ['other-income'];

const account = (
  code: string,
  slug: string,
  name: string,
  accountType: string,
  description = '',
) => ({
  name,
  slug,
  account_type: accountType,
  code,
  description,
  active: 1,
  index: 1,
  predefined: 0,
});

/**
 * Accounts that suit personal and household finances.
 */
export const PersonalAccounts = [
  // What you own.
  account('11001', 'savings-account', 'Savings Account', 'bank'),
  account(
    '11002',
    'investments',
    'Investments & Retirement',
    'non-current-asset',
    '401(k), IRA and brokerage balances.',
  ),
  account(
    '11003',
    'home',
    'Home',
    'fixed-asset',
    'What you paid for your home.',
  ),
  account(
    '11004',
    'vehicles',
    'Vehicles',
    'fixed-asset',
    'Cars and other vehicles.',
  ),

  // What you owe.
  account(
    '21001',
    'credit-card',
    'Credit Card',
    'credit-card',
    'Rename it to match your card, or add one per card.',
  ),
  account(
    '21002',
    'mortgage',
    'Mortgage',
    'long-term-liability',
    'What you still owe on your home loan. Mortgage payments reduce it.',
  ),
  account(
    '21003',
    'car-loan',
    'Car Loan',
    'long-term-liability',
    'What you still owe on your car loan. Car payments reduce it.',
  ),
  account(
    '21004',
    'other-loans',
    'Other Loans',
    'long-term-liability',
    'Student loans, personal loans and the like.',
  ),

  // Money in.
  account(
    '41001',
    'paychecks',
    'Paychecks',
    'income',
    'Take-home pay and wages.',
  ),
  account(
    '41002',
    'money-from-my-business',
    'Money from My Business',
    'income',
    'Owner draws or distributions paid to you by your business.',
  ),
  account(
    '41003',
    'interest-dividends',
    'Interest & Dividends',
    'other-income',
  ),
  account(
    '41004',
    'refunds-reimbursements',
    'Refunds & Reimbursements',
    'other-income',
  ),
  account('41005', 'gifts-received', 'Gifts Received', 'other-income'),

  // Home.
  account(
    '61001',
    'mortgage-interest',
    'Mortgage Interest',
    'expense',
    'The interest part of mortgage payments (from your Form 1098).',
  ),
  account('61002', 'rent-personal', 'Rent', 'expense'),
  account('61003', 'property-tax', 'Property Tax', 'expense'),
  account('61004', 'home-insurance', 'Home Insurance', 'expense'),
  account('61005', 'home-repairs', 'Home Repairs & Maintenance', 'expense'),
  account('61006', 'hoa-dues', 'HOA Dues', 'expense'),
  account(
    '61007',
    'utilities',
    'Utilities',
    'expense',
    'Electric, gas, water and trash.',
  ),
  account('61008', 'internet-phone', 'Internet & Phone', 'expense'),
  account('61009', 'household-supplies', 'Household Supplies', 'expense'),

  // Car and getting around.
  account('62001', 'car-loan-interest', 'Car Loan Interest', 'expense'),
  account('62002', 'car-insurance', 'Car Insurance', 'expense'),
  account('62003', 'gas-fuel', 'Gas & Fuel', 'expense'),
  account('62004', 'car-maintenance', 'Car Maintenance & Repairs', 'expense'),
  account('62005', 'car-registration', 'Car Registration & Fees', 'expense'),
  account('62006', 'parking-tolls', 'Parking & Tolls', 'expense'),
  account('62007', 'rideshare-transit', 'Rideshare & Transit', 'expense'),

  // Everyday living.
  account('63001', 'groceries', 'Groceries', 'expense'),
  account('63002', 'dining-out', 'Dining Out', 'expense'),
  account('63003', 'clothing', 'Clothing', 'expense'),
  account('63004', 'personal-care', 'Personal Care', 'expense'),
  account('63005', 'health-insurance', 'Health Insurance', 'expense'),
  account('63006', 'medical-dental', 'Medical & Dental', 'expense'),
  account('63007', 'pets', 'Pets', 'expense'),
  account('63008', 'education', 'Education', 'expense'),
  account('63009', 'entertainment', 'Entertainment & Hobbies', 'expense'),
  account('63010', 'subscriptions', 'Subscriptions & Streaming', 'expense'),
  account('63011', 'travel-vacation', 'Travel & Vacations', 'expense'),
  account('63012', 'gifts-given', 'Gifts Given', 'expense'),
  account(
    '63013',
    'charitable-donations',
    'Charitable Donations',
    'expense',
    'Keep receipts: these can be tax deductible.',
  ),

  // Money and taxes.
  account('64001', 'credit-card-interest', 'Credit Card Interest', 'expense'),
  account('64002', 'bank-fees-personal', 'Bank Fees', 'expense'),
  account(
    '64003',
    'income-taxes',
    'Income Taxes',
    'expense',
    'Estimated payments and tax due at filing.',
  ),
  account('64004', 'miscellaneous', 'Miscellaneous', 'expense'),
];

/**
 * The full starting chart of accounts for a personal company: the system
 * accounts the app needs (with friendlier names) plus the personal accounts.
 * Business-only extras such as Office Equipment and Rent are left out.
 */
export const getPersonalAccountsData = () => [
  ...AccountsData.filter(
    (acc) => Boolean(acc.predefined) || PersonalKeepSlugs.includes(acc.slug),
  ).map((acc) => ({
    ...acc,
    ...(PersonalRenames[acc.slug] || {}),
  })),
  ...PersonalAccounts,
];
