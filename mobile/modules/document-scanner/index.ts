import { Platform } from "react-native";
import { requireOptionalNativeModule } from "expo";

interface DocumentScannerNative {
  isAvailable(): boolean;
  scanAsync(blackAndWhite: boolean): Promise<string[]>;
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
