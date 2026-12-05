import { TenantSeeder } from '@/libs/migration-seed/TenantSeeder';
import { AccountsData } from '../data/accounts';
import {
  getPersonalAccountsData,
  isPersonalOrganization,
} from '../data/personal-accounts';

export default class SeedAccounts extends TenantSeeder {
  /**
   * Seeds initial accounts to the organization.
   */
  up(knex) {
    // ProBooks: a "Personal" company starts with household accounts.
    const accounts = isPersonalOrganization(this.tenant?.metadata)
      ? getPersonalAccountsData()
      : AccountsData;

    const data = accounts.map((account) => ({
      ...account,
      name: this.i18n.t(account.name),
      description: account.description ? this.i18n.t(account.description) : '',
      currencyCode: this.tenant.metadata.baseCurrency,
      seededAt: new Date(),
    }));
    return knex('accounts').then(async () => {
      // Inserts seed entries.
      return knex('accounts').insert(data);
    });
  }
}
