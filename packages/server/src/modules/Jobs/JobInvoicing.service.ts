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
import { EditLaborEntryDto, InvoiceDetailsDto } from './dtos/Job.dto';
import { JobsService } from './Jobs.service';
import {
  ERRORS,
  LABOR_INCOME_ACCOUNT_SLUG,
  LABOR_ITEM_NAME,
} from './constants';
import { buildLaborInvoiceLines } from './utils';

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
   * Edits a labor entry. When it is already on an invoice, the invoice's
   * labor lines are rebuilt from its labor entries so the invoice keeps
   * matching the hours (dates, quantities and rates).
   */
  public async editLaborEntry(entryId: number, dto: EditLaborEntryDto) {
    const entry = await this.getLaborEntryOrThrow(entryId);
    if (!entry.invoiceId) {
      return this.jobsService.editLaborEntry(entryId, dto);
    }
    const job = await this.jobsService.getJobOrThrow(entry.projectId);
    const invoiceId = entry.invoiceId;
    await this.validateBilledInvoice(invoiceId);

    return this.uow.withTransaction(async (trx: Knex.Transaction) => {
      await this.laborModel()
        .query(trx)
        .findById(entryId)
        .patch(this.jobsService.transformLaborDto(job, dto));
      await this.rebuildLaborLines(invoiceId, trx);
      return this.laborModel().query(trx).findById(entryId);
    });
  }

  /**
   * Deletes a labor entry, taking it off its invoice when it was billed.
   */
  public async deleteLaborEntry(entryId: number) {
    const entry = await this.getLaborEntryOrThrow(entryId);
    if (!entry.invoiceId) {
      return this.jobsService.deleteLaborEntry(entryId);
    }
    const invoiceId = entry.invoiceId;
    await this.validateBilledInvoice(invoiceId);

    await this.uow.withTransaction(async (trx: Knex.Transaction) => {
      await this.laborModel().query(trx).deleteById(entryId);
      await this.rebuildLaborLines(invoiceId, trx);
    });
  }

  /**
   * Replaces the invoice's labor lines with lines built from the labor
   * entries billed on it. Other lines (expenses, anything typed in) stay.
   */
  private async rebuildLaborLines(invoiceId: number, trx: Knex.Transaction) {
    const labor = await this.laborModel()
      .query(trx)
      .where('invoiceId', invoiceId);
    const laborLines = buildLaborInvoiceLines(labor).filter(
      (line) => line.quantity * line.rate > 0,
    );
    const laborItem = await this.itemModel()
      .query(trx)
      .findOne('name', LABOR_ITEM_NAME);
    const laborItemId =
      laborItem?.id ??
      (laborLines.length > 0 ? await this.getOrCreateLaborItem() : null);

    const newLines = laborLines.map((line) => ({
      itemId: laborItemId as number,
      rate: line.rate,
      quantity: line.quantity,
      description: line.description,
    }));
    await this.reimbursableInvoicing.rewriteInvoiceLines(
      invoiceId,
      (entries) => {
        const isLabor = (e: { itemId: number }) =>
          laborItemId !== null && e.itemId === laborItemId;
        const first = entries.findIndex(isLabor);
        const others = entries.filter((e) => !isLabor(e));
        const at = first === -1 ? 0 : first;
        const result = [
          ...others.slice(0, at),
          ...newLines,
          ...others.slice(at),
        ];
        if (result.length === 0) {
          throw new ServiceError(
            ERRORS.JOB_INVOICE_WOULD_BE_EMPTY,
            'This is the only line on the invoice. Delete the invoice instead.',
          );
        }
        return result;
      },
      [],
      trx,
    );
  }

  /**
   * Changes an invoice's number and dates, keeping its lines.
   */
  public async editInvoiceDetails(invoiceId: number, dto: InvoiceDetailsDto) {
    await this.validateBilledInvoice(invoiceId);
    const overrides = {
      ...(dto.invoiceNo ? { invoiceNo: dto.invoiceNo.trim() } : {}),
      ...(dto.invoiceDate
        ? { invoiceDate: moment(dto.invoiceDate).format('YYYY-MM-DD') }
        : {}),
      ...(dto.dueDate
        ? { dueDate: moment(dto.dueDate).format('YYYY-MM-DD') }
        : {}),
    };
    await this.uow.withTransaction((trx: Knex.Transaction) =>
      this.reimbursableInvoicing.rewriteInvoiceLines(
        invoiceId,
        (entries) => entries,
        [],
        trx,
        overrides as never,
      ),
    );
    return { invoiceId };
  }

  private async getLaborEntryOrThrow(entryId: number) {
    const entry = await this.laborModel().query().findById(entryId);
    if (!entry) {
      throw new ServiceError(
        ERRORS.LABOR_ENTRY_NOT_FOUND,
        'The labor entry was not found.',
      );
    }
    return entry;
  }

  private async validateBilledInvoice(invoiceId: number) {
    const invoice = await this.saleInvoiceModel().query().findById(invoiceId);
    if (!invoice) {
      throw new ServiceError(
        ERRORS.JOB_INVOICE_NOT_FOUND,
        'The invoice was not found.',
      );
    }
    if (invoice.writtenoffAt) {
      throw new ServiceError(
        ERRORS.JOB_INVOICE_WRITTEN_OFF,
        'The invoice was written off, so its hours cannot change.',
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
