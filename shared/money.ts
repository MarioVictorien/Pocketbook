export type Currency = 'MGA' | 'EUR';

export const CURRENCIES: Currency[] = ['MGA', 'EUR'];

// Borne qui garde toutes les sommes très loin de la limite des entiers sûrs.
export const MAX_AMOUNT = 1_000_000_000_000;

const THIN_SPACE = '\u202f';
const NO_BREAK_SPACE = '\u00a0';
const MINUS_SIGN = '\u2212';

export type AmountParseResult = { ok: true; value: number } | { ok: false; error: string };

export type AmountParseOptions = { allowZero: boolean; allowNegative: boolean };

const STRICTLY_POSITIVE: AmountParseOptions = { allowZero: false, allowNegative: false };

export function currencyDecimals(currency: Currency): number {
  if (currency === 'EUR') {
    return 2;
  }
  return 0;
}

export function currencySymbol(currency: Currency): string {
  if (currency === 'EUR') {
    return '€';
  }
  return 'Ar';
}

export function currencyName(currency: Currency): string {
  if (currency === 'EUR') {
    return 'Euro (€)';
  }
  return 'Ariary (Ar)';
}

export function parseAmount(
  input: string,
  currency: Currency,
  options: AmountParseOptions = STRICTLY_POSITIVE,
): AmountParseResult {
  let text = input.replace(/[\s\u00a0\u202f]+/g, ' ').trim();
  if (text === '') {
    return { ok: false, error: 'Saisissez un montant.' };
  }

  const isNegative = /^[-\u2212]/.test(text);
  if (isNegative) {
    if (!options.allowNegative) {
      return { ok: false, error: 'Le montant doit être positif.' };
    }
    text = text.slice(1).trim();
  }

  const match = /^(\d+|\d{1,3}(?: \d{3})+)(?:[.,](\d+))?$/.exec(text);
  if (!match) {
    return { ok: false, error: 'Montant illisible. Exemple : 1 250,50.' };
  }

  const wholeDigits = (match[1] ?? '').replaceAll(' ', '');
  const decimalDigits = match[2] ?? '';
  const allowedDecimals = currencyDecimals(currency);
  if (decimalDigits.length > allowedDecimals) {
    if (allowedDecimals === 0) {
      return { ok: false, error: 'L’ariary ne se divise pas : pas de décimales.' };
    }
    return { ok: false, error: `${allowedDecimals} décimales au maximum pour l’euro.` };
  }

  // Les chiffres sont concaténés : la valeur ne passe jamais par un nombre à virgule.
  const digits = (wholeDigits + decimalDigits.padEnd(allowedDecimals, '0')).replace(
    /^0+(?=\d)/,
    '',
  );
  if (digits.length > 13 || Number(digits) > MAX_AMOUNT) {
    return { ok: false, error: 'Ce montant est trop grand.' };
  }
  const value = Number(digits);
  if (value === 0) {
    if (!options.allowZero) {
      return { ok: false, error: 'Le montant ne peut pas être zéro.' };
    }
    return { ok: true, value: 0 };
  }
  if (isNegative) {
    return { ok: true, value: -value };
  }
  return { ok: true, value };
}

function splitAmount(amount: number, currency: Currency): { whole: string; decimals: string } {
  const decimalCount = currencyDecimals(currency);
  const digits = String(Math.abs(amount)).padStart(decimalCount + 1, '0');
  const wholeLength = digits.length - decimalCount;
  return { whole: digits.slice(0, wholeLength), decimals: digits.slice(wholeLength) };
}

export function formatAmount(amount: number, currency: Currency): string {
  const { whole, decimals } = splitAmount(amount, currency);
  let text = whole.replace(/\B(?=(\d{3})+$)/g, THIN_SPACE);
  if (decimals !== '') {
    text += `,${decimals}`;
  }
  if (amount < 0) {
    text = MINUS_SIGN + text;
  }
  return text + NO_BREAK_SPACE + currencySymbol(currency);
}

export function formatAmountForInput(amount: number, currency: Currency): string {
  const { whole, decimals } = splitAmount(amount, currency);
  let text = whole.replace(/\B(?=(\d{3})+$)/g, ' ');
  if (decimals !== '' && !/^0+$/.test(decimals)) {
    text += `,${decimals}`;
  }
  if (amount < 0) {
    text = `-${text}`;
  }
  return text;
}
