// Reads the text on a receipt photo, on the phone, with Google ML Kit (see android/.../ReceiptReaderModule.kt).
// Null where the native code isn't there: web (uses Tesseract.js instead), iOS and Expo Go.
import { requireOptionalNativeModule } from 'expo';

interface ReceiptReaderModule {
  /** The photo's text, one printed line per line (label and amount kept together). */
  readText(uri: string): Promise<string>;
}

export const ReceiptReader = requireOptionalNativeModule<ReceiptReaderModule>('ReceiptReader');
