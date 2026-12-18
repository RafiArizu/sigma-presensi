export function resolveLateDurationSeconds(
  lateSeconds?: number | null,
  lateMinutes?: number | null,
): number {
  const seconds = Number(lateSeconds ?? 0);
  if (Number.isFinite(seconds) && seconds > 0) return Math.floor(seconds);
  const minutes = Number(lateMinutes ?? 0);
  if (Number.isFinite(minutes) && minutes > 0) return Math.floor(minutes) * 60;
  return 0;
}

export function formatLateDurationHms(
  lateSeconds?: number | null,
  lateMinutes?: number | null,
): string {
  const totalSeconds = resolveLateDurationSeconds(lateSeconds, lateMinutes);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}
