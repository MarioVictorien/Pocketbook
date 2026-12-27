import { describe, expect, it } from 'vitest'
import type { Account, Budget, Category, Transaction } from '../../shared/types'
import {
  accountBalance,
  budgetStatus,
  canDeleteAccount,
  canDeleteCategory,
  expensesByCategory,
  filterTransactions,
  monthTotals,
  normalizeForSearch,
  transactionsOfMonth,
  transferError,
} from './finance'

const courant: Account = { id: 'courant', name: 'Courant', currency: 'EUR', openingBalance: 100000, archived: false }
const epargne: Account = { id: 'epargne', name: 'Épargne', currency: 'EUR', openingBalance: 0, archived: false }
const mvola: Account = { id: 'mvola', name: 'Mvola', currency: 'MGA', openingBalance: 500000, archived: false }
const accounts = [courant, epargne, mvola]

const categories: Category[] = [
  { id: 'courses', name: 'Courses', kind: 'expense' },
  { id: 'resto', name: 'Restaurant', kind: 'expense' },
  { id: 'salaire', name: 'Salaire', kind: 'income' },
]

function tx(partial: Partial<Transaction> & Pick<Transaction, 'id' | 'type' | 'amount'>): Transaction {
  return {
    accountId: 'courant',
    toAccountId: null,
    date: '2026-12-10',
    categoryId: partial.type === 'transfer' ? null : 'courses',
    note: '',
    ...partial,
  }
}

const transactions: Transaction[] = [
  tx({ id: 't1', type: 'income', amount: 250000, categoryId: 'salaire', date: '2026-12-01' }),
  tx({ id: 't2', type: 'expense', amount: 4550, note: 'Café crème' }),
  tx({ id: 't3', type: 'transfer', amount: 30000, toAccountId: 'epargne', date: '2026-12-15' }),
  tx({ id: 't4', type: 'expense', amount: 12000, categoryId: 'resto', date: '2026-11-30' }),
  tx({ id: 't5', type: 'expense', amount: 20000, accountId: 'mvola', date: '2026-12-02' }),
  tx({ id: 't6', type: 'expense', amount: 6000, date: '2026-12-31', note: 'Marché' }),
]

describe('soldes', () => {
  it('ajoute revenus, retire dépenses, applique les virements des deux côtés', () => {
    // 100000 + 250000 - 4550 - 30000 - 12000 - 6000
    expect(accountBalance(courant, transactions)).toBe(297450)
    expect(accountBalance(epargne, transactions)).toBe(30000)
    expect(accountBalance(mvola, transactions)).toBe(480000)
  })

  it('un virement ne change pas la somme des soldes de même devise', () => {
    const withoutTransfer = transactions.filter((item) => item.type !== 'transfer')
    const totalWith = accountBalance(courant, transactions) + accountBalance(epargne, transactions)
    const totalWithout = accountBalance(courant, withoutTransfer) + accountBalance(epargne, withoutTransfer)
    expect(totalWith).toBe(totalWithout)
  })
})

describe('totaux du mois', () => {
  it('sépare les devises et ignore les virements et les autres mois', () => {
    expect(monthTotals(transactions, accounts, '2026-12')).toEqual([
      { currency: 'EUR', income: 250000, expense: 10550 },
      { currency: 'MGA', income: 0, expense: 20000 },
    ])
  })

  it('ignore une opération dont le compte est inconnu', () => {
    const orphan = tx({ id: 'x', type: 'expense', amount: 1, accountId: 'inconnu' })
    expect(monthTotals([orphan], accounts, '2026-12')).toEqual([])
  })
})

describe('budgets', () => {
  const budget: Budget = { id: 'b1', categoryId: 'courses', amount: 10000, currency: 'EUR' }

  it('compte seulement la catégorie, la devise et le mois', () => {
    expect(budgetStatus(budget, transactions, accounts, '2026-12')).toEqual({
      budget,
      spent: 10550,
      remaining: -550,
      percent: 105,
      exceeded: true,
    })
  })

  it('ne compte pas la dépense en MGA dans un budget EUR, ni un virement', () => {
    const status = budgetStatus(budget, transactions, accounts, '2026-11')
    expect(status.spent).toBe(0)
    expect(status.percent).toBe(0)
    expect(status.exceeded).toBe(false)
  })

  it('à 100 % pile, pas d’alerte de dépassement', () => {
    const exact: Budget = { ...budget, amount: 10550 }
    const status = budgetStatus(exact, transactions, accounts, '2026-12')
    expect(status.percent).toBe(100)
    expect(status.exceeded).toBe(false)
  })
})

describe('dépenses par catégorie', () => {
  it('regroupe et trie, pour une devise', () => {
    expect(expensesByCategory(transactions, accounts, categories, '2026-12', 'EUR')).toEqual([
      { categoryId: 'courses', name: 'Courses', amount: 10550 },
    ])
    expect(expensesByCategory(transactions, accounts, [], '2026-12', 'MGA')).toEqual([
      { categoryId: 'courses', name: 'Sans catégorie', amount: 20000 },
    ])
  })

  it('trie de la plus grosse à la plus petite', () => {
    const list = [
      tx({ id: 'a', type: 'expense', amount: 100, categoryId: 'resto' }),
      tx({ id: 'b', type: 'expense', amount: 900, categoryId: 'courses' }),
    ]
    expect(expensesByCategory(list, accounts, categories, '2026-12', 'EUR').map((item) => item.categoryId)).toEqual([
      'courses',
      'resto',
    ])
  })
})

describe('liste et filtres', () => {
  it('liste le mois, la plus récente en premier', () => {
    expect(transactionsOfMonth(transactions, '2026-12').map((item) => item.id)).toEqual(['t6', 't3', 't2', 't5', 't1'])
  })

  it('départage à date égale de façon stable', () => {
    const same = [tx({ id: 'a', type: 'expense', amount: 1 }), tx({ id: 'b', type: 'expense', amount: 1 })]
    expect(transactionsOfMonth(same, '2026-12').map((item) => item.id)).toEqual(['b', 'a'])
  })

  it('recherche sans casse ni accents', () => {
    expect(normalizeForSearch('Café CRÈME')).toBe('cafe creme')
    const found = filterTransactions(transactions, { accountId: null, categoryId: null, search: 'CAFE' })
    expect(found.map((item) => item.id)).toEqual(['t2'])
  })

  it('filtre par compte, virements entrants inclus, et par catégorie', () => {
    const byAccount = filterTransactions(transactions, { accountId: 'epargne', categoryId: null, search: '' })
    expect(byAccount.map((item) => item.id)).toEqual(['t3'])
    const byCategory = filterTransactions(transactions, { accountId: null, categoryId: 'resto', search: '' })
    expect(byCategory.map((item) => item.id)).toEqual(['t4'])
    const none = filterTransactions(transactions, { accountId: 'mvola', categoryId: 'resto', search: '' })
    expect(none).toEqual([])
  })
})

describe('règles de suppression et de virement', () => {
  it('un compte utilisé, même en destination de virement, ne se supprime pas', () => {
    expect(canDeleteAccount('courant', transactions)).toBe(false)
    expect(canDeleteAccount('epargne', transactions)).toBe(false)
    expect(canDeleteAccount('vide', transactions)).toBe(true)
  })

  it('une catégorie utilisée par une opération ou un budget ne se supprime pas', () => {
    const budgets: Budget[] = [{ id: 'b', categoryId: 'loisirs', amount: 1, currency: 'EUR' }]
    expect(canDeleteCategory('courses', transactions, budgets)).toBe(false)
    expect(canDeleteCategory('loisirs', transactions, budgets)).toBe(false)
    expect(canDeleteCategory('cadeaux', transactions, budgets)).toBe(true)
  })

  it('refuse un virement entre devises différentes ou vers le même compte', () => {
    expect(transferError(courant, epargne)).toBeNull()
    expect(transferError(courant, mvola)).toBe('Un virement relie deux comptes de même devise.')
    expect(transferError(courant, courant)).toBe('Les deux comptes doivent être différents.')
    expect(transferError(undefined, courant)).toBe('Choisissez le compte de départ et le compte d’arrivée.')
  })
})
