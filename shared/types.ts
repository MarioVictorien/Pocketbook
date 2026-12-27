import type { z } from 'zod'
import type {
  accountDataSchema,
  budgetDataSchema,
  categoryDataSchema,
  exportFileSchema,
  resetRequestSchema,
  resetResponseSchema,
  syncRecordSchema,
  syncRequestSchema,
  syncResponseSchema,
  transactionDataSchema,
} from './schemas'

export type AccountData = z.infer<typeof accountDataSchema>
export type CategoryData = z.infer<typeof categoryDataSchema>
export type TransactionData = z.infer<typeof transactionDataSchema>
export type BudgetData = z.infer<typeof budgetDataSchema>

export type SyncRecord = z.infer<typeof syncRecordSchema>
export type RecordKind = 'account' | 'category' | 'transaction' | 'budget'

export type SyncRequest = z.infer<typeof syncRequestSchema>
export type SyncResponse = z.infer<typeof syncResponseSchema>
export type ResetRequest = z.infer<typeof resetRequestSchema>
export type ResetResponse = z.infer<typeof resetResponseSchema>
export type ExportFile = z.infer<typeof exportFileSchema>

export type Account = AccountData & { id: string }
export type Category = CategoryData & { id: string }
export type Transaction = TransactionData & { id: string }
export type Budget = BudgetData & { id: string }
