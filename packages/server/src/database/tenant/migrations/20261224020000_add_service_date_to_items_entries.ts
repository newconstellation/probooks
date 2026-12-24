import { Knex } from 'knex';

/**
 * The date the work on a line item was done, shown on service invoices.
 */
export async function up(knex: Knex): Promise<void> {
  await knex.schema.alterTable('items_entries', (table) => {
    table.date('service_date').nullable();
  });
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.alterTable('items_entries', (table) => {
    table.dropColumn('service_date');
  });
}
