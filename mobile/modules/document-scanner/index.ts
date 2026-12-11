import { Platform } from "react-native";
import { requireOptionalNativeModule } from "expo";

interface DocumentScannerNative {
  isAvailable(): boolean;
  scanAsync(blackAndWhite: boolean): Promise<string[]>;
  pdfPagesAsync?(uri: string, maxPages: number): Promise<string[]>;
  readTextAsync?(uri: string): Promise<string[]>;
}

const native =
  Platform.OS === "ios"
    ? requireOptionalNativeModule<DocumentScannerNative>("DocumentScanner")
    : null;

/** Whether this device has Apple's document scanner. */
export function isScannerAvailable(): boolean {
  try {
    return !!native?.isAvailable();
  } catch {
    return false;
  }
}

/**
 * Opens the document scanner. Resolves with the scanned pages as file URIs
 * (empty when cancelled). With blackAndWhite, pages come back as crisp,
 * high-contrast black and white.
 */
export async function scanDocument(blackAndWhite = true): Promise<string[]> {
  if (!native) return [];
  return native.scanAsync(blackAndWhite);
}

/**
 * Pictures of a PDF's first pages (file URIs), for previewing an imported
 * receipt. Empty when this build can't render PDFs.
 */
export async function pdfPages(uri: string, maxPages = 5): Promise<string[]> {
  if (!native?.pdfPagesAsync) return [];
  try {
    return await native.pdfPagesAsync(uri, maxPages);
  } catch {
    return [];
  }
}

/**
 * A receipt's text, line by line: the text inside a PDF, or Apple's
 * on-device text recognition for a photo or scan. Empty when unavailable.
 */
export async function readReceiptText(uri: string): Promise<string[]> {
  if (!native?.readTextAsync) return [];
  try {
    return await native.readTextAsync(uri);
  } catch {
    return [];
  }
}
