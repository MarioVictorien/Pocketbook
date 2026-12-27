import { describe, expect, it } from 'vitest';
import {
  currencyName,
  formatAmount,
  formatAmountForInput,
  MAX_AMOUNT,
  parseAmount,
  type Currency,
} from '../shared/money.ts';

function parsedValue(input: string, currency: Currency): number | string {
  const result = parseAmount(input, currency);
  return result.ok ? result.value : result.error;
}

function withPlainSpaces(text: string): string {
  return text.replace(/\s/g, ' ');
}

describe('saisie des montants', () => {
  it.each([
    ['1234,56', 'EUR', 123456],
    ['1234.56', 'EUR', 123456],
    ['1 234,56', 'EUR', 123456],
    ['1\u202f234\u00a0567,8', 'EUR', 123456780],
    ['0,01', 'EUR', 1],
    ['12', 'EUR', 1200],
    ['  7,5 ', 'EUR', 750],
    // 0,29 * 100 vaut 28,999999999999996 en virgule flottante.
    ['0,29', 'EUR', 29],
    ['1 250 000', 'MGA', 1250000],
    ['007', 'MGA', 7],
  ] as const)('« %s » en %s vaut %d', (input, currency, expected) => {
    expect(parsedValue(input, currency)).toBe(expected);
  });

  it.each([
    ['', 'EUR', /Saisissez/],
    ['   ', 'EUR', /Saisissez/],
    ['0', 'EUR', /zéro/],
    ['0,00', 'EUR', /zéro/],
    ['-5', 'EUR', /positif/],
    ['\u22125', 'EUR', /positif/],
    ['1,234', 'EUR', /2 décimales/],
    ['10,5', 'MGA', /ariary/],
    ['10,0', 'MGA', /ariary/],
    ['abc', 'EUR', /illisible/],
    ['1,2,3', 'EUR', /illisible/],
    ['12 50', 'EUR', /illisible/],
    ['1e3', 'EUR', /illisible/],
    ['99999999999999999999', 'MGA', /trop grand/],
    [String(MAX_AMOUNT + 1), 'MGA', /trop grand/],
  ] as const)('refuse « %s » en %s', (input, currency, expectedError) => {
    expect(parsedValue(input, currency)).toMatch(expectedError);
  });

  it('accepte zéro et le négatif pour un solde de départ', () => {
    const options = { allowZero: true, allowNegative: true };
    expect(parseAmount('0', 'EUR', options)).toEqual({ ok: true, value: 0 });
    expect(parseAmount('-0', 'EUR', options)).toEqual({ ok: true, value: 0 });
    expect(parseAmount('- 1 200,50', 'EUR', options)).toEqual({ ok: true, value: -120050 });
  });
});

describe('affichage des montants', () => {
  it.each([
    [1250000, 'MGA', '1 250 000 Ar'],
    [123456, 'EUR', '1 234,56 €'],
    [5, 'EUR', '0,05 €'],
    [0, 'EUR', '0,00 €'],
    [999, 'MGA', '999 Ar'],
    [-120050, 'EUR', '\u22121 200,50 €'],
  ] as const)('%d en %s', (amount, currency, expected) => {
    expect(withPlainSpaces(formatAmount(amount, currency))).toBe(expected);
  });

  it('produit un texte de saisie qui se relit à l’identique', () => {
    expect(formatAmountForInput(120000, 'EUR')).toBe('1 200');
    for (const amount of [1, 99, 100, 123456, 100050]) {
      expect(parsedValue(formatAmountForInput(amount, 'EUR'), 'EUR')).toBe(amount);
    }
    expect(formatAmountForInput(-250, 'MGA')).toBe('-250');
  });

  it('nomme les devises', () => {
    expect(currencyName('EUR')).toBe('Euro (€)');
    expect(currencyName('MGA')).toBe('Ariary (Ar)');
  });
});
