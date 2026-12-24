import {
  fetchGetStripeConnectLink,
  fetchExchangeStripeOAuth,
  fetchCreateStripeAccountLink,
  fetchCreateStripeAccountSession,
  fetchCreateStripeAccount,
  fetchConnectOwnStripeAccount,
} from '@bigcapital/sdk-ts';
import {
  useMutation,
  UseMutationOptions,
  UseMutationResult,
  UseQueryOptions,
  UseQueryResult,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { useApiFetcher } from '../../useRequest';
import { paymentServicesKeys } from '../payment-services/query-keys';
import { stripeIntegrationKeys } from './query-keys';
import type {
  GetStripeConnectLinkResponse,
  CreateStripeAccountLinkResponse,
  CreateStripeAccountSessionResponse,
  CreateStripeAccountResponse,
  CreateStripeAccountLinkBody,
  CreateStripeAccountSessionBody,
  ExchangeStripeOAuthBody,
  ConnectOwnStripeAccountBody,
} from '@bigcapital/sdk-ts';

// Create Stripe Account Link
// ------------------------------------
export const useCreateStripeAccountLink = (
  options?: UseMutationOptions<
    CreateStripeAccountLinkResponse,
    Error,
    CreateStripeAccountLinkBody
  >,
): UseMutationResult<
  CreateStripeAccountLinkResponse,
  Error,
  CreateStripeAccountLinkBody
> => {
  const fetcher = useApiFetcher({ enableCamelCaseTransform: true });

  return useMutation({
    mutationFn: (values: CreateStripeAccountLinkBody) =>
      fetchCreateStripeAccountLink(fetcher, {
        stripeAccountId: values.stripeAccountId,
      }),
    ...options,
  });
};

// Create Stripe Account Session
// ------------------------------------
export const useCreateStripeAccountSession = (
  options?: UseMutationOptions<
    CreateStripeAccountSessionResponse,
    Error,
    CreateStripeAccountSessionBody
  >,
): UseMutationResult<
  CreateStripeAccountSessionResponse,
  Error,
  CreateStripeAccountSessionBody
> => {
  const fetcher = useApiFetcher();

  return useMutation({
    mutationFn: (values: CreateStripeAccountSessionBody) =>
      fetchCreateStripeAccountSession(fetcher, {
        account: values?.account,
      }),
    ...options,
  });
};

// Create Stripe Account
// ------------------------------------
export const useCreateStripeAccount = (
  options?: UseMutationOptions<CreateStripeAccountResponse, Error, void>,
) => {
  const fetcher = useApiFetcher();

  return useMutation({
    mutationFn: () => fetchCreateStripeAccount(fetcher),
    ...options,
  });
};

// Get Stripe Account OAuth Link
// ------------------------------------
export const useGetStripeAccountLink = (
  options?: UseQueryOptions<GetStripeConnectLinkResponse, Error>,
): UseQueryResult<GetStripeConnectLinkResponse, Error> => {
  const fetcher = useApiFetcher({ enableCamelCaseTransform: true });

  return useQuery({
    queryKey: stripeIntegrationKeys.accountLink(),
    queryFn: () => fetchGetStripeConnectLink(fetcher),
    ...options,
  });
};

// Stripe Account OAuth Callback
// ------------------------------------
interface StripeAccountCallbackMutationResponse {
  success: boolean;
}

export const useSetStripeAccountCallback = (
  options?: UseMutationOptions<
    StripeAccountCallbackMutationResponse,
    Error,
    ExchangeStripeOAuthBody
  >,
): UseMutationResult<
  StripeAccountCallbackMutationResponse,
  Error,
  ExchangeStripeOAuthBody
> => {
  const fetcher = useApiFetcher();

  return useMutation({
    mutationFn: (values: ExchangeStripeOAuthBody) =>
      fetchExchangeStripeOAuth(fetcher, { code: values.code }).then(
        () => ({ success: true }) as StripeAccountCallbackMutationResponse,
      ),
    ...options,
  });
};

// Connect the server's own Stripe account (direct mode)
// ------------------------------------
export const useConnectOwnStripeAccount = (
  options?: UseMutationOptions<void, Error, ConnectOwnStripeAccountBody | void>,
): UseMutationResult<void, Error, ConnectOwnStripeAccountBody | void> => {
  const fetcher = useApiFetcher();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (values: ConnectOwnStripeAccountBody | void) =>
      fetchConnectOwnStripeAccount(fetcher, values || {}),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: paymentServicesKeys.state() });
      queryClient.invalidateQueries({ queryKey: paymentServicesKeys.list() });
    },
    ...options,
  });
};
