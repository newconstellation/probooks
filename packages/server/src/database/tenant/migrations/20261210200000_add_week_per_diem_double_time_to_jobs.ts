import { Knex } from 'knex';

/**
 * Week rates, per diem and double time for client jobs (ProBooks mobile).
 */
export async function up(knex: Knex): Promise<void> {
  await knex.schema.table('projects', (table) => {
    table.decimal('week_rate', 13, 3).nullable();
    table.decimal('per_diem_rate', 13, 3).nullable();
    table.decimal('double_time_rate', 13, 3).nullable();
  });
  await knex.schema.table('job_labor_entries', (table) => {
    table.decimal('double_time_hours', 13, 3).notNullable().defaultTo(0);
    table.decimal('double_time_rate', 13, 3).notNullable().defaultTo(0);
    table.decimal('per_diem_days', 13, 3).notNullable().defaultTo(0);
    table.decimal('per_diem_rate', 13, 3).notNullable().defaultTo(0);
  });
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.table('job_labor_entries', (table) => {
    table.dropColumn('double_time_hours');
    table.dropColumn('double_time_rate');
    table.dropColumn('per_diem_days');
    table.dropColumn('per_diem_rate');
  });
  await knex.schema.table('projects', (table) => {
    table.dropColumn('week_rate');
    table.dropColumn('per_diem_rate');
    table.dropColumn('double_time_rate');
  });
}
