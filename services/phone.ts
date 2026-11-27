/**
 * Normalizes an Indonesian mobile phone number into canonical E.164 `+628...` format.
 * Accepts `08...`, `628...`, `+628...`, and `8...` with common separators (spaces, dashes, dots, parentheses).
 * Rejects letters, double prefixes (`+620...`, `620...`, `+6262...`, `6262...`, `062...`), foreign prefixes, and invalid lengths.
 */
export function normalizeIndonesianMobilePhone(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (!/^[+\d\s().-]+$/.test(trimmed)) return null;

  const compact = trimmed.replace(/[\s().-]+/g, '');
  if (compact.includes('+', 1)) return null;

  let subscriber: string;
  if (compact.startsWith('+')) {
    if (!compact.startsWith('+62')) return null;
    subscriber = compact.slice(3);
  } else if (compact.startsWith('62')) {
    subscriber = compact.slice(2);
  } else if (compact.startsWith('0')) {
    subscriber = compact.slice(1);
  } else {
    subscriber = compact;
  }

  if (!/^8\d{8,12}$/.test(subscriber)) return null;
  return `+62${subscriber}`;
}
