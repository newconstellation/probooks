const isBlankLine = (line?: { itemId?: string | number }) => !line?.itemId;

/**
 * How many lines, from the first one, can change places. The blank line kept
 * at the end to type the next item in stays there.
 */
export function getReorderableCount(
  lines: Array<{ itemId?: string | number }>,
): number {
  if (!lines.length) return 0;
  return isBlankLine(lines[lines.length - 1]) ? lines.length - 1 : lines.length;
}

/**
 * Moves a line to another place.
 */
export function moveLine<T>(lines: T[], from: number, to: number): T[] {
  const next = [...lines];
  const [line] = next.splice(from, 1);
  next.splice(to, 0, line);
  return next;
}
