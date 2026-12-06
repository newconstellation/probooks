import {
  acceptRecognizedTransactions,
  excludeBankTransaction,
  excludeBankTransactionsBulk,
  fetchMatchedTransactions,
  matchTransaction,
  uncategorizeTransactionsBulk,
  unexcludeBankTransaction,
  unexcludeBankTransactionsBulk,
  unmatchMatchedTransaction,
} from '@bigcapital/sdk-ts';
import {
  UseMutationOptions,
  UseMutationResult,
  UseQueryOptions,
  UseQueryResult,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { useApiFetcher } from '../../../useRequest';
import { invalidateBankingQueries } from '../invalidate-banking';
import { bankingKeys } from '../query-keys';
import type {
  ExcludeBankTransactionsBulkBody,
  MatchTransactionBody,
  MatchedTransactionsResponse,
  UnmatchMatchedTransactionParams,
} from '@bigcapital/sdk-ts';
import type { QueryClient } from '@tanstack/react-query';

export function useGetBankTransactionsMatches(
  uncategorizedTransactionIds: number[],
  options?: UseQueryOptions<MatchedTransactionsResponse, Error>,
): UseQueryResult<MatchedTransactionsResponse, Error> {
  const fetcher = useApiFetcher({ enableCamelCaseTransform: true });

  return useQuery({
    ...options,
    queryKey: bankingKeys.transactionMatches(uncategorizedTransactionIds),
    queryFn: () =>
      fetchMatchedTransactions(fetcher, uncategorizedTransactionIds),
  });
}

const onValidateExcludeUncategorizedTransaction = (
  queryClient: QueryClient,
) => {
  invalidateBankingQueries(queryClient);
};

export function useExcludeUncategorizedTransaction(
  options?: UseMutationOptions<void, Error, number>,
): UseMutationResult<void, Error, number> {
  const queryClient = useQueryClient();
  const fetcher = useApiFetcher();

  return useMutation({
    ...options,
    mutationFn: (uncategorizedTransactionId: number) =>
      excludeBankTransaction(fetcher, uncategorizedTransactionId),
    onSuccess: () => onValidateExcludeUncategorizedTransaction(queryClient),
  });
}

export function useUnexcludeUncategorizedTransaction(
  options?: UseMutationOptions<void, Error, number>,
): UseMutationResult<void, Error, number> {
  const queryClient = useQueryClient();
  const fetcher = useApiFetcher();

  return useMutation({
    ...options,
    mutationFn: (uncategorizedTransactionId: number) =>
      unexcludeBankTransaction(fetcher, uncategorizedTransactionId),
    onSuccess: () => onValidateExcludeUncategorizedTransaction(queryClient),
  });
}

export function useExcludeUncategorizedTransactions(
  options?: UseMutationOptions<void, Error, ExcludeBankTransactionsBulkBody>,
): UseMutationResult<void, Error, ExcludeBankTransactionsBulkBody> {
  const queryClient = useQueryClient();
  const fetcher = useApiFetcher();

  return useMutation({
    ...options,
    mutationFn: (value: ExcludeBankTransactionsBulkBody) =>
      excludeBankTransactionsBulk(fetcher, value),
    onSuccess: () => onValidateExcludeUncategorizedTransaction(queryClient),
  });
}

export function useUnexcludeUncategorizedTransactions(
  options?: UseMutationOptions<void, Error, ExcludeBankTransactionsBulkBody>,
): UseMutationResult<void, Error, ExcludeBankTransactionsBulkBody> {
  const queryClient = useQueryClient();
  const fetcher = useApiFetcher();

  return useMutation({
    ...options,
    mutationFn: (value: ExcludeBankTransactionsBulkBody) =>
      unexcludeBankTransactionsBulk(fetcher, value),
    onSuccess: () => onValidateExcludeUncategorizedTransaction(queryClient),
  });
}

export function useMatchUncategorizedTransaction(
  props?: UseMutationOptions<void, Error, MatchTransactionBody>,
): UseMutationResult<void, Error, MatchTransactionBody> {
  const queryClient = useQueryClient();
  const fetcher = useApiFetcher();

  return useMutation({
    ...props,
    mutationFn: (value: MatchTransactionBody) =>
      matchTransaction(fetcher, value),
    onSuccess: () => {
      invalidateBankingQueries(queryClient);
    },
  });
}

/** Mutation variables (UI uses id; API path param is uncategorizedTransactionId). */
type UnmatchUncategorizedTransactionValues = {
  id: UnmatchMatchedTransactionParams['uncategorizedTransactionId'];
};

export function useUnmatchMatchedUncategorizedTransaction(
  props?: UseMutationOptions<
    void,
    Error,
    UnmatchUncategorizedTransactionValues
  >,
): UseMutationResult<void, Error, UnmatchUncategorizedTransactionValues> {
  const queryClient = useQueryClient();
  const fetcher = useApiFetcher();

  return useMutation({
    ...props,
    mutationFn: ({ id }: UnmatchUncategorizedTransactionValues) =>
      unmatchMatchedTransaction(fetcher, id),
    onSuccess: () => {
      invalidateBankingQueries(queryClient);
    },
  });
}

export type UncategorizeTransactionsBulkValues = { ids: number[] };

/**
 * Uncategorize the given categorized bank transactions in bulk (via DELETE /api/banking/categorize/bulk).
 */
export function useUncategorizeTransactionsBulkAction(
  options?: UseMutationOptions<void, Error, UncategorizeTransactionsBulkValues>,
): UseMutationResult<void, Error, UncategorizeTransactionsBulkValues> {
  const queryClient = useQueryClient();
  const fetcher = useApiFetcher();

  return useMutation({
    mutationFn: (values: UncategorizeTransactionsBulkValues) =>
      uncategorizeTransactionsBulk(fetcher, values.ids),
    onSuccess: (_res, _values) => {
      invalidateBankingQueries(queryClient);
    },
    ...options,
  });
}

/**
 * Accepts every recognized transaction of a bank account: categorizes each one
 * with what its bank rule assigned. Works in batches so a long list doesn't
 * time out; `onProgress` gets the running count.
 */
export function useAcceptRecognizedTransactions(
  options?: UseMutationOptions<
    AcceptRecognizedTransactionsTotals,
    Error,
    AcceptRecognizedTransactionsValues
  >,
): UseMutationResult<
  AcceptRecognizedTransactionsTotals,
  Error,
  AcceptRecognizedTransactionsValues
> {
  const queryClient = useQueryClient();
  const fetcher = useApiFetcher({ enableCamelCaseTransform: true });

  return useMutation({
    ...options,
    mutationFn: async ({ accountId, onProgress }) => {
      const failed: AcceptRecognizedTransactionsTotals['failed'] = [];
      let accepted = 0;

      // Hard stop so a server problem can't loop forever.
      for (let round = 0; round < 200; round++) {
        const result = await acceptRecognizedTransactions(fetcher, {
          accountId,
          limit: 50,
          skipIds: failed.map((f) => f.id),
        });
        accepted += result.accepted;
        failed.push(...result.failed);
        onProgress?.(accepted);

        if (
          result.remaining <= 0 ||
          result.accepted + result.failed.length === 0
        ) {
          break;
        }
      }
      return { accepted, failed };
    },
    onSettled: () => invalidateBankingQueries(queryClient),
  });
}

export interface AcceptRecognizedTransactionsValues {
  accountId: number;
  onProgress?: (accepted: number) => void;
}

export interface AcceptRecognizedTransactionsTotals {
  accepted: number;
  failed: Array<{ id: number; error: string }>;
}
