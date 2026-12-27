// Un jour est une chaîne AAAA-MM-JJ, un mois une chaîne AAAA-MM : aucun fuseau ne peut les décaler.
export type IsoDay = string;
export type IsoMonth = string;

export type DateParseResult = { ok: true; value: IsoDay } | { ok: false; error: string };

const MIN_YEAR = 1900;
const MAX_YEAR = 2199;

export function daysInMonth(month: IsoMonth): number {
  const [year = 0, monthNumber = 1] = month.split('-').map(Number);
  // Le jour 0 du mois suivant est le dernier jour du mois demandé.
  return new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
}

export function isIsoMonth(text: string): boolean {
  const match = /^(\d{4})-(\d{2})$/.exec(text);
  if (!match) {
    return false;
  }
  const year = Number(match[1]);
  const monthNumber = Number(match[2]);
  return year >= MIN_YEAR && year <= MAX_YEAR && monthNumber >= 1 && monthNumber <= 12;
}

export function isIsoDay(text: string): boolean {
  const match = /^(\d{4}-\d{2})-(\d{2})$/.exec(text);
  const month = match?.[1];
  if (!month || !isIsoMonth(month)) {
    return false;
  }
  const day = Number(match[2]);
  return day >= 1 && day <= daysInMonth(month);
}

export function parseFrenchDate(input: string): DateParseResult {
  const text = input.trim();
  if (text === '') {
    return { ok: false, error: 'Saisissez une date.' };
  }
  const match = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(text);
  if (!match) {
    return { ok: false, error: 'Format attendu : JJ/MM/AAAA.' };
  }
  const [, day = '', month = '', year = ''] = match;
  const isoDay = `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
  if (!isIsoDay(isoDay)) {
    return { ok: false, error: 'Cette date n’existe pas.' };
  }
  return { ok: true, value: isoDay };
}

export function formatFrenchDate(day: IsoDay): string {
  const [year, month, dayNumber] = day.split('-');
  return `${dayNumber}/${month}/${year}`;
}

export function monthOf(day: IsoDay): IsoMonth {
  return day.slice(0, 7);
}

export function isInMonth(day: IsoDay, month: IsoMonth): boolean {
  return monthOf(day) === month;
}

export function shiftMonth(month: IsoMonth, offset: number): IsoMonth {
  const [year = 0, monthNumber = 1] = month.split('-').map(Number);
  const monthIndex = year * 12 + (monthNumber - 1) + offset;
  const shiftedYear = Math.floor(monthIndex / 12);
  const shiftedMonth = (monthIndex % 12) + 1;
  return `${String(shiftedYear).padStart(4, '0')}-${String(shiftedMonth).padStart(2, '0')}`;
}

const MONTH_NAMES = [
  'janvier',
  'février',
  'mars',
  'avril',
  'mai',
  'juin',
  'juillet',
  'août',
  'septembre',
  'octobre',
  'novembre',
  'décembre',
];

export function formatMonth(month: IsoMonth): string {
  const [year, monthNumber] = month.split('-');
  return `${MONTH_NAMES[Number(monthNumber) - 1]} ${year}`;
}

export function previousDay(day: IsoDay): IsoDay {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() - 1);
  return date.toISOString().slice(0, 10);
}

const WEEKDAY_NAMES = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];

export function weekdayName(day: IsoDay): string {
  return WEEKDAY_NAMES[new Date(`${day}T00:00:00Z`).getUTCDay()] ?? '';
}

export function isTimeZone(timeZone: string): boolean {
  try {
    new Intl.DateTimeFormat('fr-FR', { timeZone });
    return true;
  } catch {
    return false;
  }
}

export function todayInTimeZone(now: Date, timeZone: string): IsoDay {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const valueOf = (type: 'year' | 'month' | 'day') =>
    parts.find((part) => part.type === type)?.value ?? '';
  return `${valueOf('year')}-${valueOf('month')}-${valueOf('day')}`;
}
