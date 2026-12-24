/**
 * Closes a default message with the company's signature, in place of the plain
 * company name that the default messages end with.
 */
export function applySignature(
  message: string,
  signature?: string | null,
): string {
  const text = signature?.trim();
  if (!text) return message;

  const body = message.trimEnd().replace(/\n\{Company Name\}$/, '');

  return `${body}\n\n${text}`;
}

/**
 * Adds the always-copied address to the blind copies, unless the email already
 * goes to it.
 */
export function addCopyTo(
  copyTo: string | null | undefined,
  mail: {
    to?: string | string[];
    cc?: string | string[];
    bcc?: string | string[];
  },
): string[] {
  const list = (value?: string | string[]) => (value ? [value].flat() : []);
  const bcc = list(mail.bcc);
  const already = [...list(mail.to), ...list(mail.cc), ...bcc].map((address) =>
    address.trim().toLowerCase(),
  );
  return copyTo && !already.includes(copyTo.trim().toLowerCase())
    ? [...bcc, copyTo]
    : bcc;
}
