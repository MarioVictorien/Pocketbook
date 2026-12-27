import { describe, expect, it } from 'vitest'
import {
  addMonths,
  formatFrenchDate,
  formatMonthLabel,
  isInMonth,
  isValidIsoDay,
  isValidTimeZone,
  monthOf,
  parseFrenchDate,
  todayInTimeZone,
} from './dates'

describe('saisie et affichage JJ/MM/AAAA', () => {
  it('lit une date française valide', () => {
    expect(parseFrenchDate('01/12/2026')).toEqual({ ok: true, value: '2026-12-01' })
    expect(parseFrenchDate('1/2/2026')).toEqual({ ok: true, value: '2026-02-01' })
    expect(parseFrenchDate(' 29.02.2028 ')).toEqual({ ok: true, value: '2028-02-29' })
  })

  it('refuse un format inconnu ou une date inexistante', () => {
    expect(parseFrenchDate('2026-12-01')).toEqual({ ok: false, error: 'Date attendue au format JJ/MM/AAAA.' })
    expect(parseFrenchDate('31/04/2026')).toEqual({ ok: false, error: 'Cette date n’existe pas.' })
    expect(parseFrenchDate('29/02/2027').ok).toBe(false)
    expect(parseFrenchDate('10/13/2026').ok).toBe(false)
  })

  it('affiche JJ/MM/AAAA', () => {
    expect(formatFrenchDate('2026-12-01')).toBe('01/12/2026')
  })

  it('valide les jours ISO', () => {
    expect(isValidIsoDay('2026-12-31')).toBe(true)
    expect(isValidIsoDay('2026-12-32')).toBe(false)
    expect(isValidIsoDay('2026-00-10')).toBe(false)
    expect(isValidIsoDay('1800-01-01')).toBe(false)
    expect(isValidIsoDay('2026-1-1')).toBe(false)
    expect(isValidIsoDay('2026-01-00')).toBe(false)
  })
})

describe('appartenance d’une date à un mois', () => {
  it('une opération du 1er décembre appartient à décembre', () => {
    expect(monthOf('2026-12-01')).toBe('2026-12')
    expect(isInMonth('2026-12-01', '2026-12')).toBe(true)
    expect(isInMonth('2026-12-01', '2026-11')).toBe(false)
    expect(isInMonth('2026-11-30', '2026-12')).toBe(false)
  })

  it('reste vrai quel que soit le fuseau du processus (aucun objet Date en jeu)', () => {
    const previous = process.env.TZ
    process.env.TZ = 'Pacific/Kiritimati'
    expect(isInMonth('2026-12-01', '2026-12')).toBe(true)
    process.env.TZ = 'Pacific/Pago_Pago'
    expect(isInMonth('2026-12-01', '2026-12')).toBe(true)
    process.env.TZ = previous
  })

  it('navigue entre les mois en passant les années', () => {
    expect(addMonths('2026-12', 1)).toBe('2027-01')
    expect(addMonths('2026-01', -1)).toBe('2025-12')
    expect(addMonths('2026-05', -17)).toBe('2024-12')
    expect(formatMonthLabel('2026-12')).toBe('décembre 2026')
  })
})

describe('jour courant dans le fuseau de référence', () => {
  it('donne le jour civil du fuseau, pas celui d’UTC', () => {
    const instant = new Date('2026-11-30T22:30:00Z')
    expect(todayInTimeZone('UTC', instant)).toBe('2026-11-30')
    expect(todayInTimeZone('Indian/Antananarivo', instant)).toBe('2026-12-01')
    expect(todayInTimeZone('America/New_York', instant)).toBe('2026-11-30')
  })

  it('reconnaît un fuseau valide', () => {
    expect(isValidTimeZone('Indian/Antananarivo')).toBe(true)
    expect(isValidTimeZone('Mars/Olympus')).toBe(false)
  })
})
