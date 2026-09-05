export const INVOICE_FILE_TYPES = ["application/pdf", "image/png", "image/jpeg", "image/webp"] as const;
export const MAX_INVOICE_FILE_BYTES = 4 * 1024 * 1024;

export interface InvoiceAttachment {
  name: string;
  mediaType: typeof INVOICE_FILE_TYPES[number];
  /** Base64 bytes, without a data URL prefix. */
  data: string;
}

export function invoiceFileError(file: { size: number; type: string }): string | null {
  if (!(INVOICE_FILE_TYPES as readonly string[]).includes(file.type)) return "Choose a PDF, PNG, JPG, or WebP invoice.";
  if (!file.size) return "This file is empty. Choose another invoice.";
  if (file.size > MAX_INVOICE_FILE_BYTES) return "This invoice is too large. Choose a file under 4 MB.";
  return null;
}
