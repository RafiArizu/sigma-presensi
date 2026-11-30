/**
 * Normalizes an Indonesian mobile phone number into canonical `+628...` format.
 * Rejects letters, double prefixes, non-Indonesian prefixes, and invalid digit lengths.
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

/**
 * Extracts the subscriber part (starting with `8`) for the `+62` prefixed tel input
 * during edit pre-fill or full-number paste without doubling the prefix.
 */
export function stripIndonesianPrefixForInput(raw: string): string {
  const normalized = normalizeIndonesianMobilePhone(raw);
  if (normalized) return normalized.slice(3);

  const compact = raw.trim().replace(/[\s().-]+/g, '');
  const singlePrefixMatch = /^(?:\+62|62|0)(8\d*)$/.exec(compact);
  if (singlePrefixMatch) return singlePrefixMatch[1];

  return raw.trim();
}

/**
 * Formats the `+62` prefixed input value into canonical `+628...` before sending to the backend.
 */
export function formatIndonesianPhoneForSubmit(inputValue: string): string | null {
  const trimmed = inputValue.trim();
  if (!trimmed) return null;
  return normalizeIndonesianMobilePhone(`+62${trimmed}`);
}

/**
 * Matches a search query against a stored phone number across canonical (`+628...`),
 * `628...`, `08...`, and bare `8...` variants as well as partial digits.
 */
export function matchesIndonesianPhoneQuery(storedPhone: string | null | undefined, query: string): boolean {
  if (!storedPhone) return false;
  const trimmedQuery = query.trim().toLowerCase();
  if (!trimmedQuery) return true;
  if (storedPhone.toLowerCase().includes(trimmedQuery)) return true;

  const cleanQuery = trimmedQuery.replace(/[\s().-]+/g, '');
  if (!cleanQuery || !/^[+\d]+$/.test(cleanQuery)) return false;

  const normalizedStored = normalizeIndonesianMobilePhone(storedPhone);
  if (!normalizedStored) return storedPhone.replace(/[\s().-]+/g, '').toLowerCase().includes(cleanQuery);

  const subscriber = normalizedStored.slice(3);
  const variants = [normalizedStored, `62${subscriber}`, `0${subscriber}`, subscriber];
  return variants.some((variant) => variant.includes(cleanQuery));
}
