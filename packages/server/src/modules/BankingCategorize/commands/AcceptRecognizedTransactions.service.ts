import { Inject, Injectable } from '@nestjs/common';
import { UncategorizedBankTransaction } from '@/modules/BankingTransactions/models/UncategorizedBankTransaction';
import { TenantModelProxy } from '@/modules/System/models/TenantBaseModel';
import { RecognizedBankTransaction } from '@/modules/BankingTranasctionsRegonize/models/RecognizedBankTransaction';
import { CategorizeBankTransaction } from './CategorizeBankTransaction';
import { CategorizeBankTransactionDto } from '../dtos/CategorizeBankTransaction.dto';
import { AcceptRecognizedTransactionsDto } from '../dtos/AcceptRecognizedTransactions.dto';

export interface AcceptRecognizedTransactionsResult {
  accepted: number;
  failed: Array<{ id: number; error: string }>;
  remaining: number;
}

/**
 * Categorizes recognized bank transactions using the category, account and
 * memo their bank rule assigned, in one go ("Accept all").
 */
@Injectable()
export class AcceptRecognizedTransactionsService {
  constructor(
    private readonly categorizeBankTransaction: CategorizeBankTransaction,

    @Inject(UncategorizedBankTransaction.name)
    private readonly uncategorizedBankTransactionModel: TenantModelProxy<
      typeof UncategorizedBankTransaction
    >,
  ) {}

  /**
   * Builds the query of recognized transactions waiting to be accepted.
   */
  private recognizedQuery(
    dto: AcceptRecognizedTransactionsDto,
    skipIds: Array<number> = [],
  ) {
    return this.uncategorizedBankTransactionModel()
      .query()
      .onBuild((q) => {
        q.whereNotNull('recognizedTransactionId');
        q.modify('notCategorized');
        q.modify('notExcluded');
        q.modify('notPending');

        // Leave out lines already matched to an invoice, bill or other
        // transaction; categorizing them too would count the money twice.
        q.whereNotExists(function () {
          this.select(1)
            .from('matched_bank_transactions')
            .whereRaw(
              'matched_bank_transactions.uncategorized_transaction_id = uncategorized_cashflow_transactions.id',
            );
        });

        if (dto.accountId) {
          q.where('accountId', dto.accountId);
        }
        if (dto.uncategorizedTransactionIds?.length > 0) {
          q.whereIn('id', dto.uncategorizedTransactionIds);
        }
        if (skipIds.length > 0) {
          q.whereNotIn('id', skipIds);
        }
      });
  }

  /**
   * Accepts up to `limit` recognized transactions. Call again while
   * `remaining` is above zero and `accepted` is above zero.
   * @param {AcceptRecognizedTransactionsDto} dto
   * @returns {Promise<AcceptRecognizedTransactionsResult>}
   */
  public async acceptRecognized(
    dto: AcceptRecognizedTransactionsDto,
  ): Promise<AcceptRecognizedTransactionsResult> {
    const limit = dto.limit || 50;
    const failed: Array<{ id: number; error: string }> = [];
    const failedIds = (dto.skipIds || []).map(Number);
    let accepted = 0;

    const transactions = await this.recognizedQuery(dto, failedIds)
      .withGraphFetched('recognizedTransaction')
      .orderBy('date', 'ASC')
      .orderBy('id', 'ASC')
      .limit(limit);

    for (const transaction of transactions) {
      const recognized = (
        transaction as UncategorizedBankTransaction & {
          recognizedTransaction?: RecognizedBankTransaction;
        }
      ).recognizedTransaction;

      if (!recognized?.assignedAccountId || !recognized?.assignedCategory) {
        failed.push({ id: transaction.id, error: 'NO_ASSIGNED_CATEGORY' });
        continue;
      }
      try {
        await this.categorizeBankTransaction.categorize(transaction.id, {
          date: transaction.date,
          creditAccountId: recognized.assignedAccountId,
          transactionType: recognized.assignedCategory,
          referenceNo: transaction.referenceNo,
          description: recognized.assignedMemo || transaction.description,
          exchangeRate: 1,
          currencyCode: transaction.currencyCode,
        } as CategorizeBankTransactionDto);
        accepted += 1;
      } catch (error) {
        failed.push({
          id: transaction.id,
          error: error?.errorType || error?.message || 'CATEGORIZE_FAILED',
        });
      }
    }
    const remaining = await this.recognizedQuery(dto, [
      ...failedIds,
      ...failed.map((f) => f.id),
    ]).resultSize();

    return { accepted, failed, remaining };
  }
}
