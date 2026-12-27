import { describe, expect, it } from 'vitest'
import { formatVersion } from '../../shared/clock'
import { syncRecordSchema } from '../../shared/schemas'
import type { Account, Budget, Transaction } from '../../shared/types'
import { buildDemoData, type DemoDraft } from './demoData'
import { budgetStatus } from './finance'

function counter(): () => string {
  let next = 0
  return () => {
    next += 1
    return `id-${next}`
  }
}

function build(today: string, existingCategoryIds: string[] = [], budgetedCategoryIds: string[] = []): DemoDraft[] {
  return buildDemoData({
    today,
    existingCategoryIds: new Set(existingCategoryIds),
    budgetedCategoryIds: new Set(budgetedCategoryIds),
    newId: counter(),
  })
}

function transactionsOf(drafts: DemoDraft[]): Transaction[] {
  const result: Transaction[] = []
  for (const draft of drafts) {
    if (draft.kind === 'transaction') {
      result.push({ id: draft.id, ...draft.data })
    }
  }
  return result
}

function accountsOf(drafts: DemoDraft[]): Account[] {
  const result: Account[] = []
  for (const draft of drafts) {
    if (draft.kind === 'account') {
      result.push({ id: draft.id, ...draft.data })
    }
  }
  return result
}

describe('données de démonstration', () => {
  it('chaque élément respecte le schéma partagé, comme une vraie saisie', () => {
    for (const draft of build('2026-12-27')) {
      const parsed = syncRecordSchema.safeParse({ ...draft, version: formatVersion(1, 0, 'demo') })
      expect(parsed.success).toBe(true)
    }
  })

  it('couvre trois mois et ne crée rien après aujourd’hui', () => {
    const dates = transactionsOf(build('2026-12-10')).map((transaction) => transaction.date)
    expect(dates.every((date) => date <= '2026-12-10')).toBe(true)
    expect(new Set(dates.map((date) => date.slice(0, 7)))).toEqual(new Set(['2026-10', '2026-11', '2026-12']))
  })

  it('traverse correctement le changement d’année', () => {
    const months = new Set(transactionsOf(build('2027-01-31')).map((transaction) => transaction.date.slice(0, 7)))
    expect(months).toEqual(new Set(['2026-11', '2026-12', '2027-01']))
  })

  it('ne relie par virement que des comptes de même devise', () => {
    const drafts = build('2026-12-27')
    const currencyById = new Map(accountsOf(drafts).map((account) => [account.id, account.currency]))
    const transfers = transactionsOf(drafts).filter((transaction) => transaction.type === 'transfer')
    expect(transfers.length).toBeGreaterThan(0)
    for (const transfer of transfers) {
      expect(currencyById.get(transfer.accountId)).toBe(currencyById.get(transfer.toAccountId ?? ''))
    }
  })

  it('ne recrée pas une catégorie présente ni ne double un budget existant', () => {
    const drafts = build('2026-12-27', ['default-alimentation', 'default-loisirs'], ['default-transport'])
    const categoryIds = drafts.filter((draft) => draft.kind === 'category').map((draft) => draft.id)
    expect(categoryIds).not.toContain('default-alimentation')
    expect(categoryIds).toContain('default-transport')
    const budgetCategories = drafts.flatMap((draft) => (draft.kind === 'budget' ? [draft.data.categoryId] : []))
    expect(budgetCategories).toEqual(['default-alimentation', 'default-loisirs'])
  })

  it('montre en fin de mois un budget dépassé et un budget proche de la limite', () => {
    const drafts = build('2026-12-27')
    const accounts = accountsOf(drafts)
    const transactions = transactionsOf(drafts)
    const budgets: Budget[] = drafts.flatMap((draft) => (draft.kind === 'budget' ? [{ id: draft.id, ...draft.data }] : []))
    const statuses = budgets.map((budget) => budgetStatus(budget, transactions, accounts, '2026-12'))
    expect(statuses.map((status) => [status.budget.categoryId, status.percent, status.exceeded])).toEqual([
      ['default-alimentation', 103, true],
      ['default-transport', 90, false],
      ['default-loisirs', 50, false],
    ])
  })
})
