import * as ImagePicker from "expo-image-picker";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import { Directory, File, Paths } from "expo-file-system";
import {
  isScannerAvailable,
  scanDocument,
} from "../../modules/document-scanner";
import { getSetting } from "./db";

export { isScannerAvailable };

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

/** Shrinks the photo and saves it under the receipt's id; returns its uri. */
export async function storeReceiptPhoto(
  sourceUri: string,
  receiptId: string,
): Promise<string> {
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
