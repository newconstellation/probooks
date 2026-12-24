# Online invoice payments (Stripe)

Probooks can add a **Pay now** button to each invoice. Clients pay on a Stripe
checkout page by card, Apple Pay, Google Pay or US bank account (ACH), and the
invoice is marked paid automatically. Recording checks, Zelle and cash by hand
keeps working as before.

## Modes

| Mode | When to use | What it needs |
|---|---|---|
| `direct` (default) | One business, self-hosted. Money goes straight into the Stripe account that owns the secret key. | Secret key, webhook secret |
| `connect` | Hosted service where each organization links its own Stripe account through Stripe Connect OAuth. | Secret key, publishable key, Connect client ID, webhook secret, redirect URL |

`STRIPE_PAYMENT_MODE` picks the mode. Without it, the mode is `connect` when
`STRIPE_PAYMENT_CLIENT_ID` is set and `direct` otherwise.

## One Stripe account per company (recommended)

In direct mode each company (workspace) can use its own Stripe account, so
separate businesses are paid into separate bank accounts:

1. In Stripe, open **Developers > API keys** for that company's account and
   copy the publishable key (`pk_live_...`) and the standard secret key
   (`sk_live_...`). A restricted key won't work, because Probooks creates the
   webhook itself.
2. In Probooks, switch to that company, open **Preferences > Payment Methods**,
   click **Set it Up**, paste both keys and click **Connect Stripe**.

Probooks checks the keys, stores them encrypted in that company's database,
and adds a webhook on the Stripe account at
`https://<your-domain>/api/webhooks/stripe/company/<organization id>/<token>`,
verified with its own signing secret. No server environment variables are
needed. Deleting the connection removes that webhook; **Change Stripe account**
reconnects with new keys.

## Shared server account (direct mode)

Companies that don't paste their own keys use the account set on the server:

1. In the Stripe dashboard, open **Developers > API keys** and copy the
   secret key (`sk_live_...`) and publishable key (`pk_live_...`). A restricted
   key works too if it can read the account, create Checkout Sessions and read
   webhooks.
2. Open **Developers > Webhooks > Add destination**. Endpoint URL:
   `https://<your-domain>/api/webhooks/stripe`. Events:
   `checkout.session.completed` and `checkout.session.async_payment_succeeded`.
   Copy the signing secret (`whsec_...`).
3. Set the server environment variables:
   ```dotenv
   STRIPE_PAYMENT_MODE=direct
   STRIPE_PAYMENT_SECRET_KEY=sk_live_...
   STRIPE_PAYMENT_PUBLISHABLE_KEY=pk_live_...
   STRIPE_PAYMENT_WEBHOOKS_SECRET=whsec_...
   ```
   With `docker-compose.coolify.yml` these are Coolify environment variables.
4. Redeploy, then in Probooks go to **Preferences > Payment Methods** and click
   **Set it Up > Connect Stripe**.
5. Payment methods shown on the checkout page come from Stripe's
   **Settings > Payment methods**. Turn on **ACH Direct Debit** there for bank
   payments.

New invoices have Stripe turned on by default (the **Payment Options** link at
the bottom of the invoice form turns it off for one invoice). Invoices made
from Jobs and recurring invoices get it too. Send the invoice by email, or use
**Share link**, and the client sees the Pay now button.

## How payments are recorded

- The checkout charges the amount still due on the invoice.
- When Stripe reports the payment as paid, Probooks creates a **Payment
  Received** for the invoice, deposited to the **Stripe Clearing** account,
  with the Stripe payment ID (`pi_...`) as the reference number. Webhook retries
  never record the same payment twice.
- Card payments are recorded right away. ACH payments are recorded when the
  bank transfer clears (usually 4 business days), through
  `checkout.session.async_payment_succeeded`.
- When Stripe pays out to your bank, record the bank deposit as a transfer from
  **Stripe Clearing**, and Stripe's fees as an expense from Stripe Clearing.
- Checkouts on the same Stripe account that did not come from a Probooks invoice
  are ignored.
