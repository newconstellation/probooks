import { Inject, Injectable } from '@nestjs/common';
import { Knex } from 'knex';
import * as moment from 'moment';
import { TenantModelProxy } from '@/modules/System/models/TenantBaseModel';
import { ServiceError } from '@/modules/Items/ServiceError';
import { UnitOfWork } from '@/modules/Tenancy/TenancyDB/UnitOfWork.service';
import { Expense } from '@/modules/Expenses/models/Expense.model';
import { Item } from '@/modules/Items/models/Item';
import { Account } from '@/modules/Accounts/models/Account.model';
import { SaleInvoice } from '@/modules/SaleInvoices/models/SaleInvoice';
import { CreateItemService } from '@/modules/Items/CreateItem.service';
import { CreateSaleInvoice } from '@/modules/SaleInvoices/commands/CreateSaleInvoice.service';
import { CreateSaleInvoiceDto } from '@/modules/SaleInvoices/dtos/SaleInvoice.dto';
import { ReimbursableExpenseInvoicing } from '@/modules/ReimbursableExpenses/ReimbursableExpenseInvoicing.service';
import { JobLaborEntry } from './models/JobLaborEntry.model';
import { JobsService } from './Jobs.service';
import {
  ERRORS,
  LABOR_INCOME_ACCOUNT_SLUG,
  LABOR_ITEM_NAME,
} from './constants';
import {
  buildInvoiceLaborLinesByJob,
  buildLaborInvoiceLines,
  isGeneratedLaborLine,
} from './utils';
import { EditLaborEntryDto } from './dtos/Job.dto';
import { InvoiceLine } from '@/modules/ReimbursableExpenses/ReimbursableExpenseInvoicing.service';

export interface InvoiceJobOptions {
  /** Add the lines to this open invoice instead of creating a new one. */
  invoiceId?: number;
  /** Only bill these labor entries. */
  laborEntryIds?: number[];
  /** Only bill these reimbursable expenses. */
  expenseIds?: number[];
}

/**
 * Builds one draft invoice for a job's unbilled labor and expenses.
 */
@Injectable()
export class JobInvoicing {
  constructor(
    private readonly jobsService: JobsService,
    private readonly createSaleInvoiceService: CreateSaleInvoice,
    private readonly createItemService: CreateItemService,
    private readonly reimbursableInvoicing: ReimbursableExpenseInvoicing,
    private readonly uow: UnitOfWork,

    @Inject(JobLaborEntry.name)
    private readonly laborModel: TenantModelProxy<typeof JobLaborEntry>,

    @Inject(Expense.name)
    private readonly expenseModel: TenantModelProxy<typeof Expense>,

    @Inject(Item.name)
    private readonly itemModel: TenantModelProxy<typeof Item>,

    @Inject(Account.name)
    private readonly accountModel: TenantModelProxy<typeof Account>,

    @Inject(SaleInvoice.name)
    private readonly saleInvoiceModel: TenantModelProxy<typeof SaleInvoice>,
  ) {}

  /**
   * Creates a draft invoice for the job's unbilled labor and reimbursable
   * expenses, attaches the receipts and marks everything as billed.
   * @param {number} jobId
   * @returns {Promise<{ invoiceId: number }>}
   */
  public async invoiceJob(
    jobId: number,
    options: InvoiceJobOptions = {},
  ): Promise<{ invoiceId: number }> {
    const job = await this.jobsService.getJobOrThrow(jobId);
    const { invoiceId, laborEntryIds, expenseIds } = options;
    const pickedOnly = !!laborEntryIds || !!expenseIds;

    if (invoiceId) {
      await this.validateTargetInvoice(invoiceId, job.contactId);
    }
    const laborQuery = this.laborModel()
      .query()
      .where('projectId', jobId)
      .whereNull('invoiceId')
      .orderBy('date');
    const expensesQuery = this.expenseModel()
      .query()
      .where('projectId', jobId)
      .where('reimbursable', true)
      .whereNull('reimburseInvoiceId')
      .whereNotNull('publishedAt')
      .withGraphFetched('attachments')
      .orderBy('paymentDate');

    if (pickedOnly) {
      laborQuery.whereIn('id', laborEntryIds || []);
      expensesQuery.whereIn('id', expenseIds || []);
    }
    const [labor, expenses] = await Promise.all([laborQuery, expensesQuery]);
    const laborLines = buildLaborInvoiceLines(labor).filter(
      (line) => line.quantity * line.rate > 0,
    );
    const billableExpenses = expenses.filter(
      (expense) => Number(expense.totalAmount) > 0,
    );
    if (laborLines.length === 0 && billableExpenses.length === 0) {
      throw new ServiceError(
        ERRORS.JOB_NOTHING_TO_INVOICE,
        'This job has no unbilled labor or expenses.',
      );
    }
    // Created in their own transactions: the invoice validators read items
    // outside of the invoice transaction.
    const laborItemId =
      laborLines.length > 0 ? await this.getOrCreateLaborItem() : null;
    const expenseItemId =
      billableExpenses.length > 0
        ? await this.reimbursableInvoicing.getOrCreateReimbursableItem()
        : null;

    const entries = [
      ...laborLines.map((line) => ({
        itemId: laborItemId,
        rate: line.rate,
        quantity: line.quantity,
        description: line.description,
      })),
      ...billableExpenses.map((expense) => ({
        itemId: expenseItemId,
        rate: Number(expense.totalAmount),
        quantity: 1,
        description: this.reimbursableInvoicing.getLineDescription(expense),
      })),
    ].map((entry, index) => ({ ...entry, index: index + 1 }));

    const attachmentKeys = [
      ...new Set(
        billableExpenses.flatMap((expense) =>
          (expense.attachments || []).map(
            (doc) => (doc as unknown as { key: string }).key,
          ),
        ),
      ),
    ];
    if (invoiceId) {
      return this.uow.withTransaction(async (trx: Knex.Transaction) => {
        await this.reimbursableInvoicing.appendLinesToInvoice(
          invoiceId,
          entries.map((entry) => ({
            itemId: entry.itemId as number,
            rate: entry.rate,
            quantity: entry.quantity,
            description: entry.description,
          })),
          attachmentKeys,
          trx,
        );
        await this.markBilled(labor, billableExpenses, invoiceId, job, trx);
        return { invoiceId };
      });
    }
    const today = moment().format('YYYY-MM-DD');
    const invoiceDTO = {
      customerId: job.contactId,
      invoiceDate: today,
      dueDate: moment().add(30, 'days').format('YYYY-MM-DD'),
      referenceNo: job.name.slice(0, 255),
      delivered: false,
      entries,
      attachments: attachmentKeys.map((key) => ({ key })),
    } as unknown as CreateSaleInvoiceDto;

    return this.uow.withTransaction(async (trx: Knex.Transaction) => {
      const invoice = await this.createSaleInvoiceService.createSaleInvoice(
        invoiceDTO,
        trx,
      );
      await this.markBilled(labor, billableExpenses, invoice.id, job, trx);
      return { invoiceId: invoice.id };
    });
  }

  /**
   * Edits a labor entry. Unbilled entries are simply saved; an entry already
   * on an invoice is saved and the invoice's labor lines are rebuilt from the
   * labor billed on it, so dates, hours and totals stay in step. Lines typed
   * by hand and expense lines are kept as they are.
   */
  public async editLaborEntry(entryId: number, dto: EditLaborEntryDto) {
    const entry = await this.jobsService.getLaborEntryOrThrow(entryId);
    if (!entry.invoiceId) {
      return this.jobsService.editLaborEntry(entryId, dto);
    }
    const invoiceId = entry.invoiceId;
    const invoice = await this.saleInvoiceModel().query().findById(invoiceId);
    if (invoice?.writtenoffAt) {
      throw new ServiceError(
        ERRORS.LABOR_INVOICE_LOCKED,
        'These hours are on an invoice that was written off, so they cannot be changed.',
      );
    }
    const job = await this.jobsService.getJobOrThrow(entry.projectId);
    const patch = this.jobsService.transformLaborDto(job, dto);
    const laborItemId = await this.getOrCreateLaborItem();

    return this.uow.withTransaction(async (trx: Knex.Transaction) => {
      await this.laborModel().query(trx).findById(entryId).patch(patch);

      if (invoice) {
        const billed = await this.laborModel()
          .query(trx)
          .where('invoiceId', invoiceId)
          .orderBy([
            { column: 'date', order: 'asc' },
            { column: 'id', order: 'asc' },
          ]);
        const laborLines: InvoiceLine[] = buildInvoiceLaborLinesByJob(
          billed,
        ).map((line) => ({
          itemId: laborItemId,
          rate: line.rate,
          quantity: line.quantity,
          description: line.description,
        }));
        await this.reimbursableInvoicing.rewriteInvoiceLines(
          invoiceId,
          (lines) => replaceLaborLines(lines, laborItemId, laborLines),
          [],
          trx,
        );
      }
      return this.laborModel().query(trx).findById(entryId);
    });
  }

  /**
   * Marks labor and expenses as billed on the given invoice.
   */
  private async markBilled(
    labor: JobLaborEntry[],
    expenses: Expense[],
    invoiceId: number,
    job: { contactId: number },
    trx: Knex.Transaction,
  ) {
    if (labor.length > 0) {
      await this.laborModel()
        .query(trx)
        .whereIn(
          'id',
          labor.map((entry) => entry.id),
        )
        .patch({ invoiceId });
    }
    for (const expense of expenses) {
      await this.expenseModel().query(trx).findById(expense.id).patch({
        reimburseInvoiceId: invoiceId,
        reimburseCustomerId: job.contactId,
        invoicedAmount: expense.totalAmount,
      });
    }
  }

  /**
   * Validates an existing invoice can take the job's lines: it belongs to the
   * job's client and was not written off.
   */
  private async validateTargetInvoice(invoiceId: number, clientId: number) {
    const invoice = await this.saleInvoiceModel().query().findById(invoiceId);

    if (!invoice) {
      throw new ServiceError(
        ERRORS.JOB_INVOICE_NOT_FOUND,
        'The invoice was not found.',
      );
    }
    if (invoice.customerId !== clientId) {
      throw new ServiceError(
        ERRORS.JOB_CLIENT_MISMATCH,
        "The invoice belongs to another client than the job's.",
      );
    }
    if (invoice.writtenoffAt) {
      throw new ServiceError(
        ERRORS.JOB_INVOICE_WRITTEN_OFF,
        'The invoice was written off and cannot take new lines.',
      );
    }
  }

  /**
   * Releases the labor and expenses billed on a deleted invoice so they can be
   * billed again.
   * @param {number} invoiceId
   * @param {Knex.Transaction} trx
   */
  public async releaseInvoice(invoiceId: number, trx?: Knex.Transaction) {
    await this.laborModel()
      .query(trx)
      .where('invoiceId', invoiceId)
      .patch({ invoiceId: null });
    await this.expenseModel()
      .query(trx)
      .where('reimburseInvoiceId', invoiceId)
      .patch({ reimburseInvoiceId: null, invoicedAmount: 0 });
  }

  /**
   * Retrieves the service item labor lines are billed with, creating it the
   * first time.
   */
  private async getOrCreateLaborItem(): Promise<number> {
    const foundItem = await this.itemModel()
      .query()
      .findOne('name', LABOR_ITEM_NAME);
    if (foundItem) return foundItem.id;

    const incomeAccount =
      (await this.accountModel()
        .query()
        .findOne('slug', LABOR_INCOME_ACCOUNT_SLUG)) ||
      (await this.accountModel()
        .query()
        .whereIn('accountType', ['income'])
        .first());

    return this.createItemService.createItem({
      name: LABOR_ITEM_NAME,
      type: 'service',
      sellable: true,
      purchasable: false,
      sellAccountId: incomeAccount?.id,
      sellDescription: 'Billable labor',
      active: true,
    });
  }
}

/**
 * Swaps an invoice's generated labor lines for new ones, putting them where
 * the first old labor line was. Other lines keep their order.
 */
export function replaceLaborLines(
  lines: InvoiceLine[],
  laborItemId: number,
  laborLines: InvoiceLine[],
): InvoiceLine[] {
  const isLabor = (line: InvoiceLine) =>
    line.itemId === laborItemId && isGeneratedLaborLine(line.description);
  const firstLabor = lines.findIndex(isLabor);
  const kept = lines.filter((line) => !isLabor(line));
  const at =
    firstLabor === -1
      ? kept.length
      : lines.slice(0, firstLabor).filter((line) => !isLabor(line)).length;
  return [...kept.slice(0, at), ...laborLines, ...kept.slice(at)];
}
