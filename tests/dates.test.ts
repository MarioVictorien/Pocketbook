import { describe, expect, it } from 'vitest';
import {
  daysInMonth,
  formatFrenchDate,
  formatMonth,
  isInMonth,
  isIsoDay,
  isIsoMonth,
  isTimeZone,
  parseFrenchDate,
  shiftMonth,
  todayInTimeZone,
  weekdayName,
} from '../shared/dates.ts';

describe('dates', () => {
  it('lit et affiche le format JJ/MM/AAAA', () => {
    expect(parseFrenchDate('01/12/2026')).toEqual({ ok: true, value: '2026-12-01' });
    expect(parseFrenchDate(' 1/2/2026 ')).toEqual({ ok: true, value: '2026-02-01' });
    expect(parseFrenchDate('29/02/2028')).toEqual({ ok: true, value: '2028-02-29' });
    expect(formatFrenchDate('2026-12-01')).toBe('01/12/2026');
  });

  it.each(['', '2026-12-01', '31/04/2026', '29/02/2026', '00/01/2026', '01/13/2026', '01/01/26'])(
    'refuse « %s »',
    (input) => {
      expect(parseFrenchDate(input).ok).toBe(false);
    },
  );

  it('rattache un jour à son mois, premier et dernier jour compris', () => {
    expect(isInMonth('2026-12-01', '2026-12')).toBe(true);
    expect(isInMonth('2026-12-31', '2026-12')).toBe(true);
    expect(isInMonth('2026-11-30', '2026-12')).toBe(false);
    expect(isInMonth('2025-12-01', '2026-12')).toBe(false);
  });

  it('change de mois en passant les années', () => {
    expect(shiftMonth('2026-12', 1)).toBe('2027-01');
    expect(shiftMonth('2026-01', -1)).toBe('2025-12');
    expect(shiftMonth('2026-05', -17)).toBe('2024-12');
  });

  it('calcule le jour courant dans le fuseau de référence, pas en UTC', () => {
    const lateEveningUtc = new Date('2026-11-30T22:30:00Z');
    expect(todayInTimeZone(lateEveningUtc, 'UTC')).toBe('2026-11-30');
    expect(todayInTimeZone(lateEveningUtc, 'Indian/Antananarivo')).toBe('2026-12-01');
    expect(todayInTimeZone(new Date('2026-12-01T03:00:00Z'), 'America/New_York')).toBe(
      '2026-11-30',
    );
  });

  it('valide et nomme', () => {
    expect(daysInMonth('2028-02')).toBe(29);
    expect(isIsoMonth('2026-13')).toBe(false);
    expect(isIsoMonth('décembre')).toBe(false);
    expect(isIsoDay('2026-12-32')).toBe(false);
    expect(isTimeZone('Indian/Antananarivo')).toBe(true);
    expect(isTimeZone('Mars/Olympus')).toBe(false);
    expect(formatMonth('2026-12')).toBe('décembre 2026');
    expect(weekdayName('2026-12-01')).toBe('mardi');
  });
});
