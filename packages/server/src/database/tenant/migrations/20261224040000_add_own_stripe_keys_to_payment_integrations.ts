import { Knex } from 'knex';

/**
 * Lets each company keep its own Stripe account: its keys (encrypted) and the
 * webhook Probooks registered on that account.
 */
export async function up(knex: Knex): Promise<void> {
  await knex.schema.alterTable('payment_integrations', (table) => {
    table.text('secret_key_encrypted').nullable();
    table.string('publishable_key').nullable();
    table.text('webhook_secret_encrypted').nullable();
    table.string('webhook_token', 64).nullable();
    table.string('webhook_endpoint_id').nullable();
  });
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.alterTable('payment_integrations', (table) => {
    table.dropColumn('secret_key_encrypted');
    table.dropColumn('publishable_key');
    table.dropColumn('webhook_secret_encrypted');
    table.dropColumn('webhook_token');
    table.dropColumn('webhook_endpoint_id');
  });
}
