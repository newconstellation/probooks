import { Knex } from 'knex';

/**
 * The email account a company sends its invoices from, who always gets a copy,
 * and the signature. Holds one row at most.
 */
export async function up(knex: Knex): Promise<void> {
  await knex.schema.createTable('mail_settings', (table) => {
    table.increments('id');
    table.string('from_address').notNullable();
    table.string('from_name').nullable();
    table.string('smtp_host').notNullable();
    table.integer('smtp_port').unsigned().notNullable();
    table.string('smtp_username').nullable();
    table.text('password_encrypted').notNullable();
    table.string('copy_to').nullable();
    table.text('signature').nullable();
    table.timestamps();
  });
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.dropTableIfExists('mail_settings');
}
