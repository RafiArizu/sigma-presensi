import { describe, expect, it } from 'vitest';
import { normalizeIndonesianMobilePhone as normalizeBackendPhone } from '../services/phone.js';
import { participantPatchSchema, participantSchema } from '../controllers/staff/StaffParticipants.controller.js';
import {
  formatIndonesianPhoneForSubmit,
  matchesIndonesianPhoneQuery,
  normalizeIndonesianMobilePhone as normalizeFrontendPhone,
  stripIndonesianPrefixForInput,
} from '../views/src/utils/phone.js';

describe('Indonesian mobile phone normalization (backend & frontend)', () => {
  const validVariants = [
    '0858823450921',
    '62858823450921',
    '+62858823450921',
    '858823450921',
    ' 0858-8234-50921 ',
    '+62 (858) 8234.50921',
    '62 858 8234 50921',
  ];

  it.each(validVariants)('normalizes %s to +62858823450921', (input) => {
    expect(normalizeBackendPhone(input)).toBe('+62858823450921');
    expect(normalizeFrontendPhone(input)).toBe('+62858823450921');
  });

  it('accepts valid length bounds (9 to 13 subscriber digits after 8-prefix check)', () => {
    expect(normalizeBackendPhone('0812345678')).toBe('+62812345678');
    expect(normalizeBackendPhone('08123456789012')).toBe('+628123456789012');
  });

  const invalidVariants = [
    '',
    '   ',
    'abc',
    '0858abc450921',
    '0858823450921a',
    '+620858823450921',
    '620858823450921',
    '+6262858823450921',
    '6262858823450921',
    '062858823450921',
    '0062858823450921',
    '++62858823450921',
    '+62+858823450921',
    '+6581234567',
    '+14155552671',
    '0215551234',
    '62215551234',
    '08123456',
    '0858823450921999',
  ];

  it.each(invalidVariants)('rejects invalid input %s', (input) => {
    expect(normalizeBackendPhone(input)).toBeNull();
    expect(normalizeFrontendPhone(input)).toBeNull();
  });

  it('strips prefix for edit & paste without doubling +62', () => {
    expect(stripIndonesianPrefixForInput('+62858823450921')).toBe('858823450921');
    expect(stripIndonesianPrefixForInput('62858823450921')).toBe('858823450921');
    expect(stripIndonesianPrefixForInput('0858823450921')).toBe('858823450921');
    expect(stripIndonesianPrefixForInput('858823450921')).toBe('858823450921');
    expect(stripIndonesianPrefixForInput('+62 858-8234-50921')).toBe('858823450921');
    expect(formatIndonesianPhoneForSubmit('858823450921')).toBe('+62858823450921');

    expect(formatIndonesianPhoneForSubmit(stripIndonesianPrefixForInput('+620858823450921'))).toBeNull();
    expect(formatIndonesianPhoneForSubmit(stripIndonesianPrefixForInput('+6581234567'))).toBeNull();
    expect(formatIndonesianPhoneForSubmit('0858823450921')).toBeNull();
  });

  it('matches phone searches across formats and partial digits without breaking text searches', () => {
    expect(matchesIndonesianPhoneQuery('+62858823450921', '+62858823450921')).toBe(true);
    expect(matchesIndonesianPhoneQuery('+62858823450921', '0858823450921')).toBe(true);
    expect(matchesIndonesianPhoneQuery('+62858823450921', '62858823450921')).toBe(true);
    expect(matchesIndonesianPhoneQuery('+62858823450921', '858-8234')).toBe(true);
    expect(matchesIndonesianPhoneQuery('+62858823450921', '50921')).toBe(true);
    expect(matchesIndonesianPhoneQuery('081234567801', '+6281234')).toBe(true);
    expect(matchesIndonesianPhoneQuery('+62858823450921', 'naufal@example.com')).toBe(false);
    expect(matchesIndonesianPhoneQuery(null, '0858')).toBe(false);
  });

  it('validates and transforms phone in participant Zod schemas including PATCH', () => {
    const basePayload = {
      name: 'Budi Santoso',
      email: 'budi.santoso@example.com',
      phone: '0858-8234-50921',
      institutionType: 'Sekolah' as const,
      institutionName: 'SMK Negeri 1',
      programType: 'PKL' as const,
      startDate: '2026-11-01',
      endDate: '2026-11-30',
    };

    const created = participantSchema.safeParse(basePayload);
    expect(created.success).toBe(true);
    if (created.success) expect(created.data.phone).toBe('+62858823450921');

    const invalidCreate = participantSchema.safeParse({ ...basePayload, phone: '+620858823450921' });
    expect(invalidCreate.success).toBe(false);

    const patchWithoutPhone = participantPatchSchema.safeParse({ name: 'Budi S.' });
    expect(patchWithoutPhone.success).toBe(true);
    if (patchWithoutPhone.success) expect(patchWithoutPhone.data.phone).toBeUndefined();

    const patchWithPhone = participantPatchSchema.safeParse({ phone: '62858823450921' });
    expect(patchWithPhone.success).toBe(true);
    if (patchWithPhone.success) expect(patchWithPhone.data.phone).toBe('+62858823450921');
  });
});
