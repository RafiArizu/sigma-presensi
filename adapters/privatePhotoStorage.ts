import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';

const PRIVATE_PHOTO_ROOT = path.resolve(process.cwd(), 'storage', 'private-attendance-photos');
const MAX_PHOTO_BYTES = 900 * 1024;
const MIN_PHOTO_BYTES = 256;

const MIME_EXTENSIONS = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
} as const;

export type AllowedPhotoMime = keyof typeof MIME_EXTENSIONS;

export type StoredPrivatePhoto = {
  storageKey: string;
  mimeType: AllowedPhotoMime;
  sizeBytes: number;
  sha256: string;
};

function matchesImageSignature(mimeType: AllowedPhotoMime, bytes: Buffer): boolean {
  if (bytes.length < 12) return false;
  if (mimeType === 'image/jpeg') {
    return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  }
  if (mimeType === 'image/png') {
    return (
      bytes[0] === 0x89
      && bytes[1] === 0x50
      && bytes[2] === 0x4e
      && bytes[3] === 0x47
      && bytes[4] === 0x0d
      && bytes[5] === 0x0a
      && bytes[6] === 0x1a
      && bytes[7] === 0x0a
    );
  }
  return (
    bytes.subarray(0, 4).toString('ascii') === 'RIFF'
    && bytes.subarray(8, 12).toString('ascii') === 'WEBP'
  );
}

export function parseValidatedPhotoDataUrl(dataUrl: string): {
  mimeType: AllowedPhotoMime;
  buffer: Buffer;
  sha256: string;
} {
  const match = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=\s]+)$/i.exec(dataUrl.trim());
  if (!match) {
    throw Object.assign(new Error('INVALID_PHOTO_FORMAT'), {
      code: 'INVALID_PHOTO_FORMAT',
      message: 'Format foto bukti harus JPEG, PNG, atau WebP.',
    });
  }

  const mimeType = match[1]!.toLowerCase() as AllowedPhotoMime;
  const base64Body = match[2]!.replace(/\s+/g, '');
  const buffer = Buffer.from(base64Body, 'base64');

  if (buffer.length < MIN_PHOTO_BYTES || buffer.length > MAX_PHOTO_BYTES) {
    throw Object.assign(new Error('INVALID_PHOTO_SIZE'), {
      code: 'INVALID_PHOTO_SIZE',
      message: 'Ukuran foto bukti harus antara 256 byte dan 900 KB.',
    });
  }

  if (!matchesImageSignature(mimeType, buffer)) {
    throw Object.assign(new Error('INVALID_PHOTO_SIGNATURE'), {
      code: 'INVALID_PHOTO_SIGNATURE',
      message: 'Isi berkas foto bukti tidak valid.',
    });
  }

  const sha256 = crypto.createHash('sha256').update(buffer).digest('hex');
  return { mimeType, buffer, sha256 };
}

function resolveSafeStoragePath(storageKey: string): string {
  const normalized = storageKey.replaceAll('\\', '/').replace(/^\/+/, '');
  const targetPath = path.resolve(PRIVATE_PHOTO_ROOT, normalized);
  if (!targetPath.startsWith(`${PRIVATE_PHOTO_ROOT}${path.sep}`)) {
    throw new Error('INVALID_PRIVATE_STORAGE_KEY');
  }
  return targetPath;
}

export async function savePrivatePhoto(input: {
  participantUserId: number;
  dataUrl: string;
  monthPartition?: string;
}): Promise<StoredPrivatePhoto> {
  const { mimeType, buffer, sha256 } = parseValidatedPhotoDataUrl(input.dataUrl);
  const partition = input.monthPartition ?? new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date()).slice(0, 7);
  const ext = MIME_EXTENSIONS[mimeType];
  const fileName = `${input.participantUserId}_${crypto.randomUUID()}.${ext}`;
  const storageKey = `${partition}/${fileName}`;
  const fullPath = resolveSafeStoragePath(storageKey);

  await fs.mkdir(path.dirname(fullPath), { recursive: true });
  await fs.writeFile(fullPath, buffer);

  return {
    storageKey,
    mimeType,
    sizeBytes: buffer.length,
    sha256,
  };
}

export type RemovePrivatePhotoResult = 'deleted' | 'missing' | 'error';

/** Removes a stored private photo file and reports whether it was deleted, already missing, or failed to unlink. */
export async function removePrivatePhotoFile(storageKey: string): Promise<RemovePrivatePhotoResult> {
  try {
    const fullPath = resolveSafeStoragePath(storageKey);
    await fs.unlink(fullPath);
    return 'deleted';
  } catch (error) {
    const code = typeof error === 'object' && error !== null && 'code' in error
      ? (error as { code?: string }).code
      : undefined;
    if (code === 'ENOENT') {
      return 'missing';
    }
    return 'error';
  }
}

export async function deletePrivatePhoto(storageKey: string): Promise<void> {
  await removePrivatePhotoFile(storageKey);
}

export async function readPrivatePhoto(storageKey: string): Promise<Buffer | null> {
  try {
    const fullPath = resolveSafeStoragePath(storageKey);
    return await fs.readFile(fullPath);
  } catch {
    return null;
  }
}
