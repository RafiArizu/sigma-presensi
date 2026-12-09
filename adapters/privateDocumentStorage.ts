import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';

const PRIVATE_DOCUMENT_ROOT = path.resolve(process.cwd(), 'storage', 'private-attendance-documents');
export const MAX_DOCUMENT_BYTES = 5 * 1024 * 1024;
const MIN_DOCUMENT_BYTES = 64;

const MIME_EXTENSIONS = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'application/pdf': 'pdf',
} as const;

export type AllowedDocumentMime = keyof typeof MIME_EXTENSIONS;

export type StoredPrivateDocument = {
  storageKey: string;
  mimeType: AllowedDocumentMime;
  sizeBytes: number;
};

function matchesDocumentSignature(mimeType: AllowedDocumentMime, bytes: Buffer): boolean {
  if (bytes.length < 5) return false;
  if (mimeType === 'image/jpeg') {
    return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  }
  if (mimeType === 'image/png') {
    return (
      bytes.length >= 8
      && bytes[0] === 0x89
      && bytes[1] === 0x50
      && bytes[2] === 0x4e
      && bytes[3] === 0x47
      && bytes[4] === 0x0d
      && bytes[5] === 0x0a
      && bytes[6] === 0x1a
      && bytes[7] === 0x0a
    );
  }
  return bytes.subarray(0, 5).toString('ascii') === '%PDF-';
}

export function parseValidatedDocumentDataUrl(dataUrl: string): {
  mimeType: AllowedDocumentMime;
  buffer: Buffer;
} {
  const match = /^data:(image\/(?:png|jpeg)|application\/pdf);base64,([A-Za-z0-9+/=\s]+)$/i.exec(dataUrl.trim());
  if (!match) {
    throw Object.assign(new Error('INVALID_DOCUMENT_FORMAT'), {
      code: 'INVALID_DOCUMENT_FORMAT',
      message: 'Format berkas bukti harus PNG, JPEG, atau PDF.',
    });
  }

  const mimeType = match[1]!.toLowerCase() as AllowedDocumentMime;
  const base64Body = match[2]!.replace(/\s+/g, '');
  const buffer = Buffer.from(base64Body, 'base64');

  if (buffer.length < MIN_DOCUMENT_BYTES || buffer.length > MAX_DOCUMENT_BYTES) {
    throw Object.assign(new Error('INVALID_DOCUMENT_SIZE'), {
      code: 'INVALID_DOCUMENT_SIZE',
      message: 'Ukuran berkas bukti maksimal 5 MB.',
    });
  }

  if (!matchesDocumentSignature(mimeType, buffer)) {
    throw Object.assign(new Error('INVALID_DOCUMENT_SIGNATURE'), {
      code: 'INVALID_DOCUMENT_SIGNATURE',
      message: 'Isi berkas bukti tidak sesuai dengan format PNG, JPEG, atau PDF.',
    });
  }

  return { mimeType, buffer };
}

function resolveSafeStoragePath(storageKey: string): string {
  const normalized = storageKey.replaceAll('\\', '/').replace(/^\/+/, '');
  const targetPath = path.resolve(PRIVATE_DOCUMENT_ROOT, normalized);
  if (!targetPath.startsWith(`${PRIVATE_DOCUMENT_ROOT}${path.sep}`)) {
    throw new Error('INVALID_PRIVATE_DOCUMENT_KEY');
  }
  return targetPath;
}

export async function savePrivateDocument(input: {
  ownerUserId: number;
  dataUrl: string;
  monthPartition?: string;
}): Promise<StoredPrivateDocument> {
  const { mimeType, buffer } = parseValidatedDocumentDataUrl(input.dataUrl);
  const partition = input.monthPartition ?? new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date()).slice(0, 7);
  const ext = MIME_EXTENSIONS[mimeType];
  const fileName = `${input.ownerUserId}_${crypto.randomUUID()}.${ext}`;
  const storageKey = `${partition}/${fileName}`;
  const absolutePath = resolveSafeStoragePath(storageKey);

  await fs.mkdir(path.dirname(absolutePath), { recursive: true });
  await fs.writeFile(absolutePath, buffer);

  return {
    storageKey,
    mimeType,
    sizeBytes: buffer.length,
  };
}

export async function readPrivateDocument(storageKey: string): Promise<Buffer | null> {
  try {
    const absolutePath = resolveSafeStoragePath(storageKey);
    return await fs.readFile(absolutePath);
  } catch {
    return null;
  }
}

export async function deletePrivateDocument(storageKey: string): Promise<void> {
  try {
    const absolutePath = resolveSafeStoragePath(storageKey);
    await fs.unlink(absolutePath);
  } catch {
    // Ignore missing document during cleanup.
  }
}
