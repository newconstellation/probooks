import {
  fetchMailSettings,
  removeMailSettings,
  saveMailSettings,
  sendTestMail,
} from '@bigcapital/sdk-ts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useApiFetcher } from '../../useRequest';
import type { SaveMailSettingsBody } from '@bigcapital/sdk-ts';

const mailSettingsKey = ['MAIL_SETTINGS'] as const;

export function useMailSettings() {
  const fetcher = useApiFetcher({ enableCamelCaseTransform: true });

  return useQuery({
    queryKey: mailSettingsKey,
    queryFn: () => fetchMailSettings(fetcher),
  });
}

export function useSaveMailSettings() {
  const fetcher = useApiFetcher({ enableCamelCaseTransform: true });
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (values: SaveMailSettingsBody) =>
      saveMailSettings(fetcher, values),
    onSuccess: (settings) =>
      queryClient.setQueryData(mailSettingsKey, settings),
  });
}

export function useRemoveMailSettings() {
  const fetcher = useApiFetcher();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: () => removeMailSettings(fetcher),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: mailSettingsKey }),
  });
}

export function useSendTestMail() {
  const fetcher = useApiFetcher({ enableCamelCaseTransform: true });

  return useMutation({ mutationFn: () => sendTestMail(fetcher) });
}
