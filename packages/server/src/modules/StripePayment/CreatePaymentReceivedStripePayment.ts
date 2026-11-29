import { Knex } from 'knex';
import { Inject, Injectable } from '@nestjs/common';
import { GetSaleInvoice } from '../SaleInvoices/queries/GetSaleInvoice.service';
import { CreatePaymentReceivedService } from '../PaymentReceived/commands/CreatePaymentReceived.serivce';
import { UnitOfWork } from '../Tenancy/TenancyDB/UnitOfWork.service';
import { AccountRepository } from '../Accounts/repositories/Account.repository';
import { PaymentReceived } from '../PaymentReceived/models/PaymentReceived';
import { TenantModelProxy } from '../System/models/TenantBaseModel';

@Injectable()
export class CreatePaymentReceiveStripePayment {
  constructor(
    private readonly getSaleInvoiceService: GetSaleInvoice,
    private readonly createPaymentReceivedService: CreatePaymentReceivedService,
    private readonly uow: UnitOfWork,
    private readonly accountRepository: AccountRepository,

    @Inject(PaymentReceived.name)
    private readonly paymentReceivedModel: TenantModelProxy<
      typeof PaymentReceived
    >,
  ) {}

  /**
   * Creates a payment received transaction associated to the given invoice.
   * Safe to call more than once for the same Stripe payment: Stripe retries
   * webhooks, so a payment already recorded under `stripeReference` is skipped.
   * @param {number} saleInvoiceId - Sale invoice id.
   * @param {number} paidAmount - Paid amount.
   * @param {string} stripeReference - Stripe payment intent (or session) id.
   */
  async createPaymentReceived(
    saleInvoiceId: number,
    paidAmount: number,
    stripeReference?: string,
  ) {
    // Create a payment received transaction under UOW envirement.
    return this.uow.withTransaction(async (trx: Knex.Transaction) => {
      if (stripeReference) {
        const alreadyRecorded = await this.paymentReceivedModel()
          .query(trx)
          .findOne({ referenceNo: stripeReference });

        if (alreadyRecorded) return null;
      }
      // Finds or creates a new stripe payment clearing account (current asset).
      const stripeClearingAccount =
        await this.accountRepository.findOrCreateStripeClearing({}, trx);

      // Retrieves the given invoice to create payment transaction associated to it.
      const invoice = await this.getSaleInvoiceService.getSaleInvoice(
        saleInvoiceId,
        trx,
      );
      // Never record more than is still owed on the invoice.
      const paymentAmount = Math.min(paidAmount, invoice.dueAmount);

      if (!(paymentAmount > 0)) return null;

      const paymentReceivedDTO = {
        customerId: invoice.customerId,
        paymentDate: new Date(),
        amount: paymentAmount,
        exchangeRate: 1,
        referenceNo: stripeReference || '',
        statement: 'Paid online with Stripe',
        depositAccountId: stripeClearingAccount.id,
        branchId: invoice.branchId,
        entries: [{ invoiceId: saleInvoiceId, paymentAmount }],
      };
      // Create a payment received transaction associated to the given invoice.
      return this.createPaymentReceivedService.createPaymentReceived(
        paymentReceivedDTO,
        trx,
      );
    });
  }
}
