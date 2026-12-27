/** Un jour civil « AAAA-MM-JJ », sans heure ni fuseau. */
export type IsoDay = string
/** Un mois « AAAA-MM ». */
export type MonthKey = string

const ISO_DAY = /^(\d{4})-(\d{2})-(\d{2})$/

function daysInMonth(year: number, month: number): number {
  // Date.UTC n'est utilisé que pour compter les jours, jamais pour situer une opération.
  return new Date(Date.UTC(year, month, 0)).getUTCDate()
}

export function isValidIsoDay(value: string): boolean {
  const match = ISO_DAY.exec(value)
  if (match === null) {
    return false
  }
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  if (year < 1900 || year > 2999 || month < 1 || month > 12 || day < 1) {
    return false
  }
  return day <= daysInMonth(year, month)
}

export type DateParseResult = { ok: true; value: IsoDay } | { ok: false; error: string }

/** Lit une date saisie en JJ/MM/AAAA (séparateurs / . ou - tolérés). */
export function parseFrenchDate(input: string): DateParseResult {
  const match = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(input.trim())
  if (match === null) {
    return { ok: false, error: 'Date attendue au format JJ/MM/AAAA.' }
  }
  const day = (match[1] ?? '').padStart(2, '0')
  const month = (match[2] ?? '').padStart(2, '0')
  const year = match[3] ?? ''
  const iso = `${year}-${month}-${day}`
  if (!isValidIsoDay(iso)) {
    return { ok: false, error: 'Cette date n’existe pas.' }
  }
  return { ok: true, value: iso }
}

export function formatFrenchDate(day: IsoDay): string {
  const [year, month, date] = day.split('-')
  return `${date}/${month}/${year}`
}

/** Le mois d'une opération se lit dans sa date civile : aucun décalage UTC possible. */
export function monthOf(day: IsoDay): MonthKey {
  return day.slice(0, 7)
}

export function isInMonth(day: IsoDay, month: MonthKey): boolean {
  return monthOf(day) === month
}

export function addMonths(month: MonthKey, delta: number): MonthKey {
  const [yearText, monthText] = month.split('-')
  const index = Number(yearText) * 12 + (Number(monthText) - 1) + delta
  const year = Math.floor(index / 12)
  const monthNumber = (index % 12) + 1
  return `${year}-${String(monthNumber).padStart(2, '0')}`
}

const MONTH_NAMES = [
  'janvier', 'février', 'mars', 'avril', 'mai', 'juin',
  'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre',
]

export function formatMonthLabel(month: MonthKey): string {
  const [yearText, monthText] = month.split('-')
  const name = MONTH_NAMES[Number(monthText) - 1] ?? ''
  return `${name} ${yearText}`
}

/** Le jour civil en cours dans un fuseau donné (celui du serveur par défaut). */
export function todayInTimeZone(timeZone: string, now: Date): IsoDay {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now)
  const year = parts.find((part) => part.type === 'year')?.value ?? ''
  const month = parts.find((part) => part.type === 'month')?.value ?? ''
  const day = parts.find((part) => part.type === 'day')?.value ?? ''
  return `${year}-${month}-${day}`
}

export function isValidTimeZone(timeZone: string): boolean {
  try {
    new Intl.DateTimeFormat('en-CA', { timeZone })
    return true
  } catch {
    return false
  }
}
