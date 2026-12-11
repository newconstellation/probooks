import * as ImagePicker from "expo-image-picker";
import * as DocumentPicker from "expo-document-picker";
import { randomUUID } from "expo-crypto";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import { Directory, File, Paths } from "expo-file-system";
import {
  isScannerAvailable,
  pdfPages,
  readReceiptText,
  scanDocument,
} from "../../modules/document-scanner";
import { getSetting } from "./db";

export { isScannerAvailable, pdfPages, readReceiptText };

/**
 * Scans a receipt with Apple's document scanner: edges found, cropped,
 * straightened, and (unless turned off in Settings) black and white.
 * Returns the first page, or null when cancelled.
 */
export async function scanReceipt(): Promise<string | null> {
  const color = (await getSetting("scanColor")) === "1";
  const pages = await scanDocument(!color);
  return pages[0] || null;
}

/**
 * Receipt photos are shrunk to a readable size and kept in the app's own
 * documents folder, so they survive until they're uploaded (and after).
 */

const receiptsDir = () => new Directory(Paths.document, "receipts");

export async function takeReceiptPhoto(
  source: "camera" | "library",
): Promise<string | null> {
  if (source === "camera") {
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) {
      throw new Error(
        "Allow camera access for ProBooks mobile in the iPhone Settings app.",
      );
    }
  }
  const options: ImagePicker.ImagePickerOptions = {
    mediaTypes: ["images"],
    quality: 1,
  };
  const result =
    source === "camera"
      ? await ImagePicker.launchCameraAsync(options)
      : await ImagePicker.launchImageLibraryAsync(options);
  if (result.canceled || !result.assets?.[0]) return null;
  return result.assets[0].uri;
}

/** Whether a stored receipt is a PDF rather than a picture. */
export function isPdf(uri?: string | null): boolean {
  return !!uri && /\.pdf$/i.test(uri.split("?")[0]);
}

export interface ImportedReceipt {
  uri: string;
  name: string;
}

/**
 * Picks a receipt file saved on the phone (Files, iCloud Drive, a PDF from
 * Uber, Amazon or an airline). PDFs are kept as PDFs; pictures are treated
 * like photos.
 */
export async function importReceiptFile(): Promise<ImportedReceipt | null> {
  const result = await DocumentPicker.getDocumentAsync({
    type: ["application/pdf", "image/*"],
    copyToCacheDirectory: true,
    multiple: false,
  });
  if (result.canceled || !result.assets?.[0]) return null;
  const asset = result.assets[0];
  const pdf =
    asset.mimeType === "application/pdf" || /\.pdf$/i.test(asset.name || "");
  if (pdf && !isPdf(asset.uri)) {
    // Keep the .pdf ending so the app and the upload know what it is.
    const copy = new File(Paths.cache, `import-${randomUUID()}.pdf`);
    new File(asset.uri).copy(copy);
    return { uri: copy.uri, name: asset.name };
  }
  return { uri: asset.uri, name: asset.name };
}

/**
 * Guesses the quick tag from an imported file's name ("Uber receipt.pdf").
 */
export function guessTagFromName(name: string): string | null {
  const n = name.toLowerCase();
  if (/uber|lyft|taxi|cab\b/.test(n)) return "rideshare";
  if (/bag(gage)?\b|baggage/.test(n)) return "baggage";
  if (
    /delta|united|american air|southwest|jetblue|alaska|spirit|frontier|airline|boarding|flight/.test(
      n,
    )
  )
    return "airfare";
  if (/hotel|marriott|hilton|hyatt|airbnb|lodging/.test(n)) return "lodging";
  if (/parking|park ?mobile|spothero|toll/.test(n)) return "parking";
  return null;
}

/**
 * Saves a receipt under its id and returns its uri. Photos are shrunk to a
 * readable size; PDFs are kept as they are.
 */
export async function storeReceiptPhoto(
  sourceUri: string,
  receiptId: string,
): Promise<string> {
  if (isPdf(sourceUri)) {
    const dir = receiptsDir();
    if (!dir.exists) dir.create({ intermediates: true });
    const target = new File(dir, `${receiptId}.pdf`);
    if (target.exists) target.delete();
    new File(sourceUri).copy(target);
    return target.uri;
  }
  const context = ImageManipulator.manipulate(sourceUri);
  context.resize({ width: 1600 });
  const image = await context.renderAsync();
  const saved = await image.saveAsync({
    compress: 0.7,
    format: SaveFormat.JPEG,
  });

  const dir = receiptsDir();
  if (!dir.exists) dir.create({ intermediates: true });
  const target = new File(dir, `${receiptId}.jpg`);
  if (target.exists) target.delete();
  new File(saved.uri).move(target);
  return target.uri;
}

export function deleteReceiptPhoto(uri: string | null) {
  if (!uri) return;
  try {
    const file = new File(uri);
    if (file.exists) file.delete();
  } catch {
    // The photo is already gone.
  }
}
