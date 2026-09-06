const extensions = {
  "application/pdf": "pdf",
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
} as const;

/** Use the validated MIME type, never an uploaded file's extension. */
export function uuidFileName(mediaType: keyof typeof extensions): string {
  return `${globalThis.crypto.randomUUID()}.${extensions[mediaType]}`;
}

/** Preserve names already assigned by the client; anonymize other callers too. */
export function normalizeAttachmentName(name: string, mediaType: keyof typeof extensions): string {
  const uuidName = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.(pdf|png|jpg|webp)$/i;
  return uuidName.test(name) && name.endsWith(`.${extensions[mediaType]}`)
    ? name
    : uuidFileName(mediaType);
}
