export type Currency = 'MGA' | 'EUR'

export const CURRENCIES: readonly Currency[] = ['MGA', 'EUR']

export function currencyDecimals(currency: Currency): number {
  if (currency === 'EUR') {
    return 2
  }
  return 0
}

export function currencySymbol(currency: Currency): string {
  if (currency === 'EUR') {
    return '€'
  }
  return 'Ar'
}

export type AmountParseResult = { ok: true; value: number } | { ok: false; error: string }

// Séparateurs de milliers tolérés à la saisie : espace, espace insécable, espace fine insécable.
const THOUSANDS_SPACES = /[\s\u00a0\u202f]/g

export function parseAmount(input: string, currency: Currency): AmountParseResult {
  const compact = input.trim().replace(THOUSANDS_SPACES, '')
  if (compact === '') {
    return { ok: false, error: 'Saisissez un montant.' }
  }
  if (compact.startsWith('-')) {
    return { ok: false, error: 'Le montant ne peut pas être négatif.' }
  }
  const match = /^(\d+)(?:[.,](\d*))?$/.exec(compact)
  if (match === null) {
    return { ok: false, error: 'Montant invalide : chiffres, et une virgule ou un point pour les décimales.' }
  }
  const integerPart = match[1] ?? ''
  const decimalPart = match[2] ?? ''
  const allowedDecimals = currencyDecimals(currency)
  if (decimalPart.length > allowedDecimals) {
    if (allowedDecimals === 0) {
      return { ok: false, error: 'L’ariary ne prend pas de décimales.' }
    }
    return { ok: false, error: `Pas plus de ${allowedDecimals} décimales en ${currency}.` }
  }
  // Calcul en chaîne puis entier : aucune multiplication en virgule flottante.
  const minorUnits = integerPart + decimalPart.padEnd(allowedDecimals, '0')
  const value = Number(minorUnits)
  if (!Number.isSafeInteger(value)) {
    return { ok: false, error: 'Montant trop grand.' }
  }
  if (value === 0) {
    return { ok: false, error: 'Le montant doit être supérieur à zéro.' }
  }
  return { ok: true, value }
}

/** Solde de départ : zéro et négatif (découvert) permis, mêmes règles de format sinon. */
export function parseOpeningBalance(input: string, currency: Currency): AmountParseResult {
  const trimmed = input.trim()
  if (trimmed === '') {
    return { ok: true, value: 0 }
  }
  const negative = trimmed.startsWith('-') || trimmed.startsWith('−')
  const unsigned = negative ? trimmed.slice(1) : trimmed
  if (/^[0\s.,]+$/.test(unsigned) && /\d/.test(unsigned)) {
    return { ok: true, value: 0 }
  }
  const parsed = parseAmount(unsigned, currency)
  if (!parsed.ok) {
    return parsed
  }
  return { ok: true, value: negative ? -parsed.value : parsed.value }
}

function groupThousands(digits: string): string {
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, '\u202f')
}

/** Affiche un montant en unités mineures au format français : « 1 250 000 Ar », « 1 234,56 € ». */
export function formatAmount(minorUnits: number, currency: Currency): string {
  const negative = minorUnits < 0
  const absolute = String(Math.abs(minorUnits))
  const decimals = currencyDecimals(currency)
  let text: string
  if (decimals === 0) {
    text = groupThousands(absolute)
  } else {
    const padded = absolute.padStart(decimals + 1, '0')
    const integerPart = padded.slice(0, padded.length - decimals)
    const decimalPart = padded.slice(padded.length - decimals)
    text = `${groupThousands(integerPart)},${decimalPart}`
  }
  const sign = negative ? '−' : ''
  return `${sign}${text}\u00a0${currencySymbol(currency)}`
}

/** Valeur à pré-remplir dans un champ de saisie lors d'une modification. */
export function amountToInput(minorUnits: number, currency: Currency): string {
  const decimals = currencyDecimals(currency)
  const absolute = String(Math.abs(minorUnits))
  if (decimals === 0) {
    return absolute
  }
  const padded = absolute.padStart(decimals + 1, '0')
  return `${padded.slice(0, padded.length - decimals)},${padded.slice(padded.length - decimals)}`
}
