import { AccountsData } from './accounts';
import {
  getPersonalAccountsData,
  isPersonalOrganization,
} from './personal-accounts';
import { ACCOUNT_TYPE } from '@/constants/accounts';

describe('Personal chart of accounts', () => {
  const accounts = getPersonalAccountsData();

  it('detects a personal company from its industry', () => {
    expect(isPersonalOrganization({ industry: 'Personal' })).toBe(true);
    expect(isPersonalOrganization({ industry: ' personal ' })).toBe(true);
    expect(isPersonalOrganization({ industry: 'Technology' })).toBe(false);
    expect(isPersonalOrganization(undefined)).toBe(false);
  });

  it('keeps every system account the app looks up by slug', () => {
    const slugs = accounts.map((a) => a.slug);
    AccountsData.filter((a) => a.predefined).forEach((a) =>
      expect(slugs).toContain(a.slug),
    );
    expect(slugs).toContain('other-income');
  });

  it('has the household accounts', () => {
    const names = accounts.map((a) => a.name);
    [
      'Checking Account',
      'Savings Account',
      'Credit Card',
      'Mortgage',
      'Car Loan',
      'Mortgage Interest',
      'Groceries',
      'Utilities',
      'Paychecks',
    ].forEach((name) => expect(names).toContain(name));
    expect(names).not.toContain('Office Equipment');
  });

  it('uses unique names and codes, and valid account types', () => {
    const types = Object.values(ACCOUNT_TYPE);
    const names = accounts.map((a) => a.name);
    // Upstream seeds Owner's Equity and Drawings with the same code (30003).
    const codes = accounts.map((a) => a.code).filter((c) => c !== '30003');
    expect(new Set(names).size).toBe(names.length);
    expect(new Set(codes).size).toBe(codes.length);
    accounts.forEach((a) => expect(types).toContain(a.account_type));
  });
});
