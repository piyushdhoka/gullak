// Receipt scanning in the Android app: take or pick a photo, read its text on the phone with Google ML Kit
// (modules/receipt-reader). The photo never leaves the device and is never stored. The iPhone app is the PWA
// and uses receipt-ocr.web.ts; both files have the same exports, so screens import '@/lib/receipt-ocr'.

import * as ImagePicker from 'expo-image-picker';

import { ReceiptReader } from '../../modules/receipt-reader';

/** False on iOS native and Expo Go, where there is no on-device reader. */
export const canScanReceipts = ReceiptReader != null;

export type ScanProgress = { stage: 'loading' | 'reading'; progress: number };

/** A photo to read: a local file address on the phone. (On the web it's the browser's File.) */
export type ReceiptPhoto = { uri: string };

/** Opens the camera (`camera: true`) or the photo picker. Null if the person cancels or says no to the camera. */
export async function pickReceiptPhoto({ camera = false }: { camera?: boolean } = {}): Promise<ReceiptPhoto | null> {
  if (camera) {
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) throw new Error('Camera access is off. Turn it on in Settings › Apps › Gullak › Permissions.');
  }
  const options: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 1 };
  const result = camera ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
  const uri = result.canceled ? null : result.assets[0]?.uri;
  return uri ? { uri } : null;
}

/**
 * Hands a photo taken on home (the camera button) to the Add screen. The id goes in the link
 * (/add?receipt=<id>); reading it doesn't remove it, because the Add screen can be set up more than once
 * while it opens. Only the latest photo is kept. Same as receipt-ocr.web.ts.
 */
let pending: { id: string; photo: ReceiptPhoto } | null = null;
export function setPendingReceipt(photo: ReceiptPhoto): string {
  const id = Date.now().toString(36);
  pending = { id, photo };
  return id;
}
export function getPendingReceipt(id: string | undefined): ReceiptPhoto | null {
  return id && pending?.id === id ? pending.photo : null;
}

/** Reads the text on a receipt photo, on the phone. */
export async function readReceiptText(photo: ReceiptPhoto, onProgress?: (p: ScanProgress) => void): Promise<string> {
  if (!ReceiptReader) throw new Error('Scanning receipts needs the installed Gullak app.');
  onProgress?.({ stage: 'reading', progress: 0.3 });
  const text = await ReceiptReader.readText(photo.uri);
  onProgress?.({ stage: 'reading', progress: 1 });
  return text;
}
