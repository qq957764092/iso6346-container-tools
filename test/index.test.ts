import { describe, expect, it } from 'vitest';
import {
  buildFreeTimeExtensionEmail,
  calculateTieredDdFee,
  computeIso6346CheckDigit,
  computeLastFreeDay,
  containersToCsv,
  countDays,
  decodeIso6346SizeType,
  extractAndValidateContainers,
  formatDdStatement,
  identifyCarrier,
  validateContainerNumber,
} from '../src/index.js';

describe('container-tracker (ISO 6346 & D&D)', () => {
  it('computes official ISO 6346 check digits accurately', () => {
    // Official ISO 6346 specification standard example: CSQU305438 -> check digit 3
    expect(computeIso6346CheckDigit('CSQU305438')).toBe(3);
    expect(computeIso6346CheckDigit('MSKU907032')).toBe(3);
    expect(computeIso6346CheckDigit('INVALID')).toBeNull();
  });

  it('validates correct, mistyped and 10-char container numbers and identifies carriers', () => {
    const ok = validateContainerNumber('CSQU 305438-3');
    expect(ok.isValidFormat).toBe(true);
    expect(ok.isValidCheckDigit).toBe(true);
    expect(ok.normalized).toBe('CSQU3054383');

    const badDigit = validateContainerNumber('CSQU3054389');
    expect(badDigit.isValidFormat).toBe(true);
    expect(badDigit.isValidCheckDigit).toBe(false);
    expect(badDigit.expectedCheckDigit).toBe(3);
    expect(badDigit.correctedNumber).toBe('CSQU3054383');

    const missingDigit = validateContainerNumber('MAEU123456');
    expect(missingDigit.isValidFormat).toBe(false);
    expect(missingDigit.expectedCheckDigit).not.toBeNull();
    expect(missingDigit.carrier?.name).toBe('Maersk');

    expect(identifyCarrier('MSCU')?.type).toBe('carrier');
    expect(identifyCarrier('TRHU')?.type).toBe('leasing');
  });

  it('extracts and deduplicates multiple containers from B/L text', () => {
    const list = extractAndValidateContainers(
      'Containers: CSQU3054383, MSKU9070323 and duplicate CSQU 3054383 plus TRHU4512894.'
    );
    expect(list.length).toBe(3);
    expect(list[0].isValidCheckDigit).toBe(true);
    expect(list[1].carrier?.name).toBe('Maersk');
    expect(list[2].carrier?.type).toBe('leasing');
  });

  it('calculates LFD and 3-tier Demurrage & Detention fees accurately (with and without weekends)', () => {
    // Dec 1 to Dec 16 inclusive = 16 calendar days, 7 free -> 9 chargeable days
    // Tier 1: 4d * 120 = 480; Tier 2: 5d * 185 = 925; Tier 3: 0d -> 1405 per container
    expect(countDays('2026-12-01', '2026-12-16', false)).toBe(16);
    expect(computeLastFreeDay('2026-12-01', 7, false)).toBe('2026-12-07');

    const res = calculateTieredDdFee({
      startDate: '2026-12-01',
      endDate: '2026-12-16',
      freeDays: 7,
      containerCount: 2,
      tiers: [
        { days: 4, ratePerDay: 120 },
        { days: 5, ratePerDay: 185 },
        { days: null, ratePerDay: 260 },
      ],
    });
    expect(res.chargeableDays).toBe(9);
    expect(res.perContainerTotal).toBe(1405);
    expect(res.grandTotal).toBe(2810);

    // Excluding weekends: Dec 1 (Tue) to Dec 7 (Mon) has 5 weekdays (Dec 1,2,3,4,7)
    expect(countDays('2026-12-01', '2026-12-07', true)).toBe(5);
    expect(computeLastFreeDay('2026-12-01', 5, true)).toBe('2026-12-07');
  });

  it('generates a clean Free Time Extension request email', () => {
    const email = buildFreeTimeExtensionEmail({
      containerNo: 'MSKU9070323',
      carrierName: 'Maersk',
      containerType: '40HQ',
      extraDays: 7,
      portName: 'Rotterdam',
    });
    expect(email).toContain('Subject: Free Time Extension Request – MSKU9070323 (40HQ)');
    expect(email).toContain('Dear Maersk Operations');
    expect(email).toContain('7 additional Demurrage & Detention free days');
    expect(email).toContain('at Rotterdam');
  });

  it('decodes ISO 6346 4-char size/type codes, exports CSV and formats D&D statements', () => {
    expect(decodeIso6346SizeType('45G1')?.shortName).toBe('40HQ');
    expect(decodeIso6346SizeType('22G1')?.shortName).toBe('20GP');
    expect(decodeIso6346SizeType('45R1')?.shortName).toBe('40RH');
    expect(decodeIso6346SizeType('XXXX')).toBeNull();

    const csv = containersToCsv([validateContainerNumber('CSQU3054383')]);
    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv).toContain('"CSQU3054383","VALID"');

    const res = calculateTieredDdFee({
      startDate: '2026-12-01',
      endDate: '2026-12-16',
      freeDays: 7,
      containerCount: 1,
      tiers: [
        { days: 4, ratePerDay: 120 },
        { days: 5, ratePerDay: 185 },
        { days: null, ratePerDay: 260 },
      ],
    });
    const stmt = formatDdStatement({
      lang: 'zh',
      mode: 'combined',
      containerNo: 'CSQU3054383',
      containerType: '40HQ',
      qty: 1,
      currency: 'USD',
      combined: res,
    });
    expect(stmt).toContain('USD 1,405');
    expect(stmt).toContain('LFD 2026-12-07');
  });
});

describe('container-tracker: real-world fixes', () => {
  it('reads check digits separated by hyphen, space or slash', async () => {
    const { extractAndValidateContainers } = await import('../src/index.js');
    const list = extractAndValidateContainers('CNTR: CSQU 305438-3 / CSQU 305438 3, CSQU305438/3');
    expect(list).toHaveLength(1);
    expect(list[0].isValidCheckDigit).toBe(true);
    expect(list[0].normalized).toBe('CSQU3054383');
  });
  it('rejects codes whose 4th letter is not U, J or Z', async () => {
    const { validateContainerNumber, extractAndValidateContainers } = await import('../src/index.js');
    expect(validateContainerNumber('ABCD1234567').formatIssue).toBe('category');
    expect(extractAndValidateContainers('INVOICE ABCD1234567 HSCODE6802930')).toHaveLength(0);
    expect(validateContainerNumber('CSQU305438').formatIssue).toBe('missing-digit');
  });
  it('counts free days in working days but charges calendar days after the LFD', async () => {
    const { calculateTieredDdFee } = await import('../src/index.js');
    // Tue 1 Dec 2026, 5 working free days -> LFD Mon 7 Dec; return Mon 14 Dec -> 7 chargeable days
    const r = calculateTieredDdFee({ startDate: '2026-12-01', endDate: '2026-12-14', freeDays: 5, containerCount: 1, tiers: [{ days: null, ratePerDay: 100 }], excludeWeekends: true });
    expect(r.lastFreeDay).toBe('2026-12-07');
    expect(r.chargeableDays).toBe(7);
    expect(r.grandTotal).toBe(700);
    const wk = calculateTieredDdFee({ startDate: '2026-12-01', endDate: '2026-12-14', freeDays: 5, containerCount: 1, tiers: [{ days: null, ratePerDay: 100 }], excludeWeekends: true, chargeWorkingDaysOnly: true });
    expect(wk.chargeableDays).toBe(5);
  });
  it('has no last free day when there are no free days', async () => {
    const { calculateTieredDdFee } = await import('../src/index.js');
    const r = calculateTieredDdFee({ startDate: '2026-12-01', endDate: '2026-12-03', freeDays: 0, containerCount: 2, tiers: [{ days: null, ratePerDay: 50 }] });
    expect(r.lastFreeDay).toBe('');
    expect(r.chargeableDays).toBe(3);
    expect(r.grandTotal).toBe(300);
  });
  it('calls the owner a lessor, not a carrier, for leasing prefixes and only lists confident carrier prefixes', async () => {
    const { identifyCarrier } = await import('../src/index.js');
    expect(identifyCarrier('SEGU')?.type).toBe('leasing');
    expect(identifyCarrier('KMTU')).toBeNull();
    expect(identifyCarrier('COSU')).toBeNull();
    expect(identifyCarrier('PCIU')?.prefills).toBe(false);
  });
});

