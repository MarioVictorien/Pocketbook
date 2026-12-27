import { z } from 'zod'
import { isValidIsoDay } from './dates'

export const currencySchema = z.enum(['MGA', 'EUR'])

const idSchema = z.string().min(1).max(64)
const nameSchema = z.string().trim().min(1).max(80)
const isoDaySchema = z.string().refine(isValidIsoDay, 'Date invalide')
const positiveAmountSchema = z.number().int().positive().max(Number.MAX_SAFE_INTEGER)
// Version = horloge logique hybride, comparable en ordre lexicographique (voir clock.ts).
export const versionSchema = z.string().regex(/^\d{15}-\d{6}-[A-Za-z0-9_-]{1,64}$/)

export const accountDataSchema = z.object({
  name: nameSchema,
  currency: currencySchema,
  openingBalance: z.number().int().min(-Number.MAX_SAFE_INTEGER).max(Number.MAX_SAFE_INTEGER),
  archived: z.boolean(),
})

export const categoryDataSchema = z.object({
  name: nameSchema,
  kind: z.enum(['expense', 'income']),
})

export const transactionDataSchema = z
  .object({
    type: z.enum(['expense', 'income', 'transfer']),
    accountId: idSchema,
    toAccountId: idSchema.nullable(),
    amount: positiveAmountSchema,
    date: isoDaySchema,
    categoryId: idSchema.nullable(),
    note: z.string().max(500),
  })
  .superRefine((data, context) => {
    if (data.type === 'transfer') {
      if (data.toAccountId === null || data.toAccountId === data.accountId) {
        context.addIssue({ code: 'custom', message: 'Un virement relie deux comptes distincts', path: ['toAccountId'] })
      }
      if (data.categoryId !== null) {
        context.addIssue({ code: 'custom', message: 'Un virement n’a pas de catégorie', path: ['categoryId'] })
      }
    } else {
      if (data.toAccountId !== null) {
        context.addIssue({ code: 'custom', message: 'Seul un virement a un compte de destination', path: ['toAccountId'] })
      }
      if (data.categoryId === null) {
        context.addIssue({ code: 'custom', message: 'Une dépense ou un revenu a une catégorie', path: ['categoryId'] })
      }
    }
  })

export const budgetDataSchema = z.object({
  categoryId: idSchema,
  amount: positiveAmountSchema,
  currency: currencySchema,
})

const envelope = {
  id: idSchema,
  version: versionSchema,
  deleted: z.boolean(),
}

export const syncRecordSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('account'), ...envelope, data: accountDataSchema }),
  z.object({ kind: z.literal('category'), ...envelope, data: categoryDataSchema }),
  z.object({ kind: z.literal('transaction'), ...envelope, data: transactionDataSchema }),
  z.object({ kind: z.literal('budget'), ...envelope, data: budgetDataSchema }),
])

const MAX_RECORDS_PER_REQUEST = 20000

export const generationSchema = z.string().min(1).max(64)

export const syncRequestSchema = z.object({
  generation: generationSchema,
  cursor: z.number().int().min(0),
  changes: z.array(syncRecordSchema).max(MAX_RECORDS_PER_REQUEST),
})

export const syncResponseSchema = z.object({
  generation: generationSchema,
  cursor: z.number().int().min(0),
  reset: z.boolean(),
  changes: z.array(syncRecordSchema),
  timeZone: z.string().min(1),
})

export const resetRequestSchema = z.object({
  generation: generationSchema,
  records: z.array(syncRecordSchema).max(MAX_RECORDS_PER_REQUEST),
})

export const resetResponseSchema = z.object({
  generation: generationSchema,
  cursor: z.number().int().min(0),
})

export const healthResponseSchema = z.object({
  ok: z.literal(true),
  timeZone: z.string().min(1),
})

export const exportFileSchema = z.object({
  app: z.literal('pocketbook'),
  exportVersion: z.literal(1),
  exportedAt: z.string(),
  records: z.array(syncRecordSchema),
})
