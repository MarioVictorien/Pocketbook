import { addMonths, monthOf, type IsoDay } from '../../shared/dates'
import type { AccountData, BudgetData, CategoryData, TransactionData } from '../../shared/types'

export type DemoDraft =
  | { kind: 'account'; id: string; deleted: false; data: AccountData }
  | { kind: 'category'; id: string; deleted: false; data: CategoryData }
  | { kind: 'transaction'; id: string; deleted: false; data: TransactionData }
  | { kind: 'budget'; id: string; deleted: false; data: BudgetData }

type DemoInput = {
  today: IsoDay
  existingCategoryIds: ReadonlySet<string>
  budgetedCategoryIds: ReadonlySet<string>
  newId: () => string
}

// Mêmes identifiants que les catégories par défaut : elles sont réutilisées si elles existent encore.
const DEMO_CATEGORIES: Array<{ id: string; data: CategoryData }> = [
  { id: 'default-alimentation', data: { name: 'Alimentation', kind: 'expense' } },
  { id: 'default-transport', data: { name: 'Transport', kind: 'expense' } },
  { id: 'default-logement', data: { name: 'Logement', kind: 'expense' } },
  { id: 'default-sante', data: { name: 'Santé', kind: 'expense' } },
  { id: 'default-loisirs', data: { name: 'Loisirs', kind: 'expense' } },
  { id: 'default-factures', data: { name: 'Factures', kind: 'expense' } },
  { id: 'default-salaire', data: { name: 'Salaire', kind: 'income' } },
  { id: 'default-ventes', data: { name: 'Ventes', kind: 'income' } },
]

type AccountRole = 'courant' | 'epargne' | 'mvola' | 'especes'

type PlannedOperation = {
  day: number
  type: 'expense' | 'income' | 'transfer'
  account: AccountRole
  toAccount: AccountRole | null
  categoryId: string | null
  amount: number
  note: string
}

// Montants en unités mineures : centimes pour l'euro, ariary entiers.
const MONTHLY_PLAN: PlannedOperation[] = [
  { day: 1, type: 'income', account: 'courant', toAccount: null, categoryId: 'default-salaire', amount: 240000, note: 'Salaire' },
  { day: 2, type: 'expense', account: 'courant', toAccount: null, categoryId: 'default-logement', amount: 75000, note: 'Loyer appartement' },
  { day: 3, type: 'transfer', account: 'courant', toAccount: 'epargne', categoryId: null, amount: 30000, note: 'Épargne du mois' },
  { day: 5, type: 'expense', account: 'courant', toAccount: null, categoryId: 'default-alimentation', amount: 8640, note: 'Supermarché' },
  { day: 8, type: 'expense', account: 'courant', toAccount: null, categoryId: 'default-factures', amount: 4599, note: 'Abonnement internet' },
  { day: 12, type: 'expense', account: 'courant', toAccount: null, categoryId: 'default-alimentation', amount: 6415, note: 'Marché, légumes' },
  { day: 15, type: 'expense', account: 'courant', toAccount: null, categoryId: 'default-loisirs', amount: 3200, note: 'Cinéma et restaurant' },
  { day: 19, type: 'expense', account: 'courant', toAccount: null, categoryId: 'default-alimentation', amount: 11280, note: 'Courses de la semaine' },
  { day: 22, type: 'expense', account: 'courant', toAccount: null, categoryId: 'default-alimentation', amount: 15120, note: 'Épicerie fine, café en grains' },
  { day: 24, type: 'expense', account: 'courant', toAccount: null, categoryId: 'default-loisirs', amount: 1850, note: 'Café avec Léa' },
  { day: 2, type: 'income', account: 'mvola', toAccount: null, categoryId: 'default-ventes', amount: 350000, note: 'Vente artisanat' },
  { day: 4, type: 'transfer', account: 'mvola', toAccount: 'especes', categoryId: null, amount: 100000, note: 'Retrait' },
  { day: 6, type: 'expense', account: 'especes', toAccount: null, categoryId: 'default-transport', amount: 15000, note: 'Taxi-be' },
  { day: 10, type: 'expense', account: 'especes', toAccount: null, categoryId: 'default-alimentation', amount: 38500, note: 'Marché d’Analakely' },
  { day: 14, type: 'expense', account: 'mvola', toAccount: null, categoryId: 'default-transport', amount: 45000, note: 'Carburant' },
  { day: 20, type: 'expense', account: 'mvola', toAccount: null, categoryId: 'default-sante', amount: 60000, note: 'Pharmacie' },
  { day: 26, type: 'expense', account: 'especes', toAccount: null, categoryId: 'default-transport', amount: 12000, note: 'Taxi' },
]

const DEMO_ACCOUNTS: Array<{ role: AccountRole; data: AccountData }> = [
  { role: 'courant', data: { name: 'Compte courant', currency: 'EUR', openingBalance: 125000, archived: false } },
  { role: 'epargne', data: { name: 'Livret épargne', currency: 'EUR', openingBalance: 300000, archived: false } },
  { role: 'mvola', data: { name: 'Mvola', currency: 'MGA', openingBalance: 450000, archived: false } },
  { role: 'especes', data: { name: 'Espèces', currency: 'MGA', openingBalance: 120000, archived: false } },
]

const DEMO_BUDGETS: BudgetData[] = [
  { categoryId: 'default-alimentation', amount: 40000, currency: 'EUR' },
  { categoryId: 'default-transport', amount: 80000, currency: 'MGA' },
  { categoryId: 'default-loisirs', amount: 10000, currency: 'EUR' },
]

const MONTHS_OF_HISTORY = 3

/** Trois mois d'opérations jusqu'à aujourd'hui : rien dans le futur. */
export function buildDemoData(input: DemoInput): DemoDraft[] {
  const drafts: DemoDraft[] = []

  for (const category of DEMO_CATEGORIES) {
    if (!input.existingCategoryIds.has(category.id)) {
      drafts.push({ kind: 'category', id: category.id, deleted: false, data: category.data })
    }
  }

  const accountIds = new Map<AccountRole, string>()
  for (const account of DEMO_ACCOUNTS) {
    const id = input.newId()
    accountIds.set(account.role, id)
    drafts.push({ kind: 'account', id, deleted: false, data: account.data })
  }

  const currentMonth = monthOf(input.today)
  const todayDay = Number(input.today.slice(8, 10))
  for (let offset = MONTHS_OF_HISTORY - 1; offset >= 0; offset -= 1) {
    const month = addMonths(currentMonth, -offset)
    for (const planned of MONTHLY_PLAN) {
      if (offset === 0 && planned.day > todayDay) {
        continue
      }
      const accountId = accountIds.get(planned.account) ?? ''
      let toAccountId: string | null = null
      if (planned.toAccount !== null) {
        toAccountId = accountIds.get(planned.toAccount) ?? ''
      }
      drafts.push({
        kind: 'transaction',
        id: input.newId(),
        deleted: false,
        data: {
          type: planned.type,
          accountId,
          toAccountId,
          amount: planned.amount,
          date: `${month}-${String(planned.day).padStart(2, '0')}`,
          categoryId: planned.categoryId,
          note: planned.note,
        },
      })
    }
  }

  for (const budget of DEMO_BUDGETS) {
    if (!input.budgetedCategoryIds.has(budget.categoryId)) {
      drafts.push({ kind: 'budget', id: input.newId(), deleted: false, data: budget })
    }
  }

  return drafts
}
