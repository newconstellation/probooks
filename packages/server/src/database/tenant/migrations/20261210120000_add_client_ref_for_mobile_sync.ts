import { Knex } from 'knex';

/**
 * Adds a client reference to receipts (expenses) and labor entries. ProBooks
 * mobile saves records on the phone first and sends them when it is online;
 * the reference lets the server recognize a record it already received, so a
 * retried upload never creates a duplicate.
 */
export async function up(knex: Knex): Promise<void> {
  await knex.schema.table('expenses_transactions', (table) => {
    table.string('client_ref', 64).nullable().unique();
  });
  await knex.schema.table('job_labor_entries', (table) => {
    table.string('client_ref', 64).nullable().unique();
  });
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.table('job_labor_entries', (table) => {
    table.dropUnique(['client_ref']);
    table.dropColumn('client_ref');
  });
  await knex.schema.table('expenses_transactions', (table) => {
    table.dropUnique(['client_ref']);
    table.dropColumn('client_ref');
  });
}
