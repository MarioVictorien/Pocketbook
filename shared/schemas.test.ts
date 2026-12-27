import { describe, expect, it } from 'vitest'
import { transactionDataSchema } from './schemas'

const base = { accountId: 'a', amount: 100, date: '2026-12-01', note: '' }

describe('schéma d’une opération', () => {
  it('accepte une dépense et un virement bien formés', () => {
    expect(transactionDataSchema.safeParse({ ...base, type: 'expense', toAccountId: null, categoryId: 'c' }).success).toBe(true)
    expect(transactionDataSchema.safeParse({ ...base, type: 'transfer', toAccountId: 'b', categoryId: null }).success).toBe(true)
  })

  it('refuse un virement vers le même compte, sans destination ou avec catégorie', () => {
    expect(transactionDataSchema.safeParse({ ...base, type: 'transfer', toAccountId: 'a', categoryId: null }).success).toBe(false)
    expect(transactionDataSchema.safeParse({ ...base, type: 'transfer', toAccountId: null, categoryId: null }).success).toBe(false)
    expect(transactionDataSchema.safeParse({ ...base, type: 'transfer', toAccountId: 'b', categoryId: 'c' }).success).toBe(false)
  })

  it('refuse une dépense sans catégorie ou avec destination, un montant décimal ou nul, une date fausse', () => {
    expect(transactionDataSchema.safeParse({ ...base, type: 'income', toAccountId: null, categoryId: null }).success).toBe(false)
    expect(transactionDataSchema.safeParse({ ...base, type: 'expense', toAccountId: 'b', categoryId: 'c' }).success).toBe(false)
    expect(transactionDataSchema.safeParse({ ...base, amount: 1.5, type: 'expense', toAccountId: null, categoryId: 'c' }).success).toBe(false)
    expect(transactionDataSchema.safeParse({ ...base, amount: 0, type: 'expense', toAccountId: null, categoryId: 'c' }).success).toBe(false)
    expect(transactionDataSchema.safeParse({ ...base, date: '2026-02-30', type: 'expense', toAccountId: null, categoryId: 'c' }).success).toBe(false)
  })
})
