import type { ApiFetcher } from "./fetch-utils";
import type { components } from "./schema";

export const MAIL_SETTINGS_ROUTES = {
  ROOT: "/api/mail-settings",
  TEST: "/api/mail-settings/test",
} as const;

export type MailSettings = components["schemas"]["MailSettingsResponseDto"];
export type SaveMailSettingsBody = components["schemas"]["SaveMailSettingsDto"];
export type SendTestMailResponse =
  components["schemas"]["SendTestMailResponseDto"];

export async function fetchMailSettings(
  fetcher: ApiFetcher,
): Promise<MailSettings> {
  const get = fetcher.path(MAIL_SETTINGS_ROUTES.ROOT).method("get").create();
  const { data } = await get({});
  return data;
}

export async function saveMailSettings(
  fetcher: ApiFetcher,
  body: SaveMailSettingsBody,
): Promise<MailSettings> {
  const put = fetcher.path(MAIL_SETTINGS_ROUTES.ROOT).method("put").create();
  const { data } = await put(body);
  return data;
}

export async function removeMailSettings(fetcher: ApiFetcher): Promise<void> {
  const remove = fetcher
    .path(MAIL_SETTINGS_ROUTES.ROOT)
    .method("delete")
    .create();
  await remove({});
}

export async function sendTestMail(
  fetcher: ApiFetcher,
): Promise<SendTestMailResponse> {
  const post = fetcher.path(MAIL_SETTINGS_ROUTES.TEST).method("post").create();
  const { data } = await post({});
  return data;
}
