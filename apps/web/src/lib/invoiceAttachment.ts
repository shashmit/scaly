import { invoiceFileError, type InvoiceAttachment } from "../../../../shared/invoiceAttachment";
import { uuidFileName } from "../../../../shared/fileName";

export { invoiceFileError };
export type { InvoiceAttachment };

export function readInvoiceAttachment(file: File): Promise<InvoiceAttachment> {
  const error = invoiceFileError(file);
  if (error) return Promise.reject(new Error(error));
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Could not read this file. Try attaching it again."));
    reader.onload = () => resolve({
      name: uuidFileName(file.type as InvoiceAttachment["mediaType"]),
      mediaType: file.type as InvoiceAttachment["mediaType"],
      data: String(reader.result).split(",")[1],
    });
    reader.readAsDataURL(file);
  });
}
