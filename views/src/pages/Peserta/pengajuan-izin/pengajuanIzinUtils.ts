import type { LeaveStatus } from '../../../api/pesertaLeave';
import styles from '../../../styles/pesertaPage/PengajuanIzinPage.module.css';

export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
export const ALLOWED_UPLOAD_TYPES = new Set(['image/png', 'image/jpeg', 'application/pdf']);

export function todayJakartaIso(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date());
}

export function formatDate(isoDate: string): string {
  const date = new Date(`${isoDate}T00:00:00+07:00`);
  if (Number.isNaN(date.getTime())) return isoDate;
  return new Intl.DateTimeFormat('id-ID', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Jakarta' }).format(date);
}

export function formatRange(startDate: string, endDate: string): string {
  if (startDate === endDate) return formatDate(startDate);
  return `${formatDate(startDate)} – ${formatDate(endDate)}`;
}

export function formatDateTime(value: string | null | undefined): string {
  if (!value) return '-';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return `${new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Asia/Jakarta',
  }).format(date)} WIB`;
}

export function formatDocumentType(mimeType: string | null | undefined): string {
  if (mimeType === 'application/pdf') return 'Dokumen PDF';
  if (mimeType === 'image/png') return 'Gambar PNG';
  if (mimeType === 'image/jpeg') return 'Gambar JPEG';
  return 'Berkas Lampiran';
}

export function statusPillClass(status: LeaveStatus): string {
  if (status === 'approved') return styles.detailPillApproved;
  if (status === 'rejected') return styles.detailPillRejected;
  if (status === 'cancelled') return styles.detailPillCancelled;
  return styles.detailPillPending;
}

export function statusLabel(status: LeaveStatus): string {
  if (status === 'approved') return 'Disetujui';
  if (status === 'rejected') return 'Ditolak';
  if (status === 'cancelled') return 'Dibatalkan';
  return 'Menunggu';
}

export function statusClass(status: LeaveStatus): string {
  if (status === 'approved') return styles.statusApproved;
  if (status === 'rejected') return styles.statusRejected;
  if (status === 'cancelled') return styles.statusCancelled;
  return styles.statusPending;
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') resolve(reader.result);
      else reject(new Error('Gagal membaca berkas yang dipilih.'));
    };
    reader.onerror = () => reject(new Error('Gagal membaca berkas yang dipilih.'));
    reader.readAsDataURL(file);
  });
}

export async function readValidatedAttachment(file: File): Promise<{ name: string; size: number; dataUrl: string }> {
  if (!ALLOWED_UPLOAD_TYPES.has(file.type)) {
    throw new Error('Format berkas bukti harus PNG, JPEG, atau PDF.');
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    throw new Error('Ukuran berkas bukti maksimal 5 MB.');
  }
  const dataUrl = await readFileAsDataUrl(file);
  return { name: file.name, size: file.size, dataUrl };
}

export function formatFileSize(bytes: number): string {
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}
