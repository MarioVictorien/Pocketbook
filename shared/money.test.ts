import { describe, expect, it } from 'vitest'
import { amountToInput, currencySymbol, formatAmount, parseAmount, parseOpeningBalance } from './money'

// Intl et l'usage français séparent les milliers par une espace fine insécable.
const NNBSP = '\u202f'
const NBSP = '\u00a0'

describe('parseAmount', () => {
  it('accepte la virgule et le point en EUR, en centimes entiers', () => {
    expect(parseAmount('12,34', 'EUR')).toEqual({ ok: true, value: 1234 })
    expect(parseAmount('12.34', 'EUR')).toEqual({ ok: true, value: 1234 })
    expect(parseAmount('12,3', 'EUR')).toEqual({ ok: true, value: 1230 })
    expect(parseAmount('12', 'EUR')).toEqual({ ok: true, value: 1200 })
    expect(parseAmount('12,', 'EUR')).toEqual({ ok: true, value: 1200 })
  })

  it('évite les erreurs de virgule flottante (0,1 + 0,2, 1,15)', () => {
    expect(parseAmount('1,15', 'EUR')).toEqual({ ok: true, value: 115 })
    expect(parseAmount('0,29', 'EUR')).toEqual({ ok: true, value: 29 })
  })

  it('accepte les espaces de milliers, ordinaires ou insécables', () => {
    expect(parseAmount('1 250 000', 'MGA')).toEqual({ ok: true, value: 1250000 })
    expect(parseAmount(`1${NNBSP}234${NBSP}567,89`, 'EUR')).toEqual({ ok: true, value: 123456789 })
    expect(parseAmount('  42  ', 'MGA')).toEqual({ ok: true, value: 42 })
  })

  it('refuse zéro, le négatif, le vide et le texte', () => {
    expect(parseAmount('0', 'MGA').ok).toBe(false)
    expect(parseAmount('0,00', 'EUR').ok).toBe(false)
    expect(parseAmount('-5', 'EUR')).toEqual({ ok: false, error: 'Le montant ne peut pas être négatif.' })
    expect(parseAmount('', 'EUR')).toEqual({ ok: false, error: 'Saisissez un montant.' })
    expect(parseAmount('abc', 'EUR').ok).toBe(false)
    expect(parseAmount('1,2,3', 'EUR').ok).toBe(false)
    expect(parseAmount('1e5', 'EUR').ok).toBe(false)
  })

  it('refuse plus de décimales que la devise n’en permet', () => {
    expect(parseAmount('10,5', 'MGA')).toEqual({ ok: false, error: 'L’ariary ne prend pas de décimales.' })
    expect(parseAmount('10,555', 'EUR')).toEqual({ ok: false, error: 'Pas plus de 2 décimales en EUR.' })
  })

  it('refuse un montant qui dépasse les entiers sûrs', () => {
    expect(parseAmount('99999999999999999', 'MGA')).toEqual({ ok: false, error: 'Montant trop grand.' })
  })
})

describe('parseOpeningBalance', () => {
  it('accepte vide, zéro et négatif', () => {
    expect(parseOpeningBalance('', 'EUR')).toEqual({ ok: true, value: 0 })
    expect(parseOpeningBalance('0,00', 'EUR')).toEqual({ ok: true, value: 0 })
    expect(parseOpeningBalance('-12,50', 'EUR')).toEqual({ ok: true, value: -1250 })
    expect(parseOpeningBalance('−1 000', 'MGA')).toEqual({ ok: true, value: -1000 })
    expect(parseOpeningBalance('1 000', 'MGA')).toEqual({ ok: true, value: 1000 })
  })

  it('garde les autres règles de saisie', () => {
    expect(parseOpeningBalance('1,5', 'MGA').ok).toBe(false)
    expect(parseOpeningBalance('--3', 'EUR').ok).toBe(false)
  })
})

describe('formatAmount', () => {
  it('formate l’ariary sans décimale', () => {
    expect(formatAmount(1250000, 'MGA')).toBe(`1${NNBSP}250${NNBSP}000${NBSP}Ar`)
    expect(formatAmount(0, 'MGA')).toBe(`0${NBSP}Ar`)
  })

  it('formate l’euro avec deux décimales et la virgule', () => {
    expect(formatAmount(123456, 'EUR')).toBe(`1${NNBSP}234,56${NBSP}€`)
    expect(formatAmount(5, 'EUR')).toBe(`0,05${NBSP}€`)
    expect(formatAmount(100, 'EUR')).toBe(`1,00${NBSP}€`)
  })

  it('affiche le signe moins pour un solde négatif', () => {
    expect(formatAmount(-1050, 'EUR')).toBe(`−10,50${NBSP}€`)
  })
})

describe('amountToInput et currencySymbol', () => {
  it('produit une saisie relisible par parseAmount', () => {
    expect(amountToInput(123456, 'EUR')).toBe('1234,56')
    expect(amountToInput(7, 'EUR')).toBe('0,07')
    expect(amountToInput(1250000, 'MGA')).toBe('1250000')
    expect(parseAmount(amountToInput(987, 'EUR'), 'EUR')).toEqual({ ok: true, value: 987 })
  })

  it('donne le symbole de chaque devise', () => {
    expect(currencySymbol('MGA')).toBe('Ar')
    expect(currencySymbol('EUR')).toBe('€')
  })
})
