import { Knex } from 'knex';

/**
 * The hours worked on a line item and the rates its amount was worked out
 * from: a day rate that covers the hours before overtime, then hourly overtime
 * and double time.
 */
export async function up(knex: Knex): Promise<void> {
  await knex.schema.alterTable('items_entries', (table) => {
    table.string('work_start', 5).nullable();
    table.string('work_end', 5).nullable();
    table.decimal('day_rate', 15, 5).nullable();
    table.decimal('overtime_after', 5, 2).nullable();
    table.decimal('overtime_rate', 15, 5).nullable();
    table.decimal('double_time_after', 5, 2).nullable();
    table.decimal('double_time_rate', 15, 5).nullable();
  });
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.alterTable('items_entries', (table) => {
    table.dropColumn('work_start');
    table.dropColumn('work_end');
    table.dropColumn('day_rate');
    table.dropColumn('overtime_after');
    table.dropColumn('overtime_rate');
    table.dropColumn('double_time_after');
    table.dropColumn('double_time_rate');
  });
}
