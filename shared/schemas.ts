import { z } from 'zod';
import { isIsoDay, isTimeZone } from './dates.ts';
import { MAX_AMOUNT } from './money.ts';

export const MAX_MUTATIONS_PER_REQUEST = 500;
export const MAX_NAME_LENGTH = 60;
export const MAX_NOTE_LENGTH = 200;

const idSchema = z.string().min(1).max(200);
// Plus court que idSchema : le serveur en dérive les identifiants du journal des modifications écartées.
const importedIdSchema = z.string().min(1).max(100);
const timestampSchema = z.int().nonnegative();
const nameSchema = z.string().trim().min(1).max(MAX_NAME_LENGTH);
const positiveAmountSchema = z.int().positive().max(MAX_AMOUNT);
const daySchema = z.string().refine(isIsoDay, 'Jour invalide');

export const currencySchema = z.enum(['MGA', 'EUR']);
export const categoryKindSchema = z.enum(['expense', 'income']);
export const categoryIconSchema = z.enum([
  'basket',
  'utensils',
  'home',
  'bolt',
  'car',
  'heart',
  'graduation',
  'party',
  'shirt',
  'gift',
  'phone',
  'plane',
  'paw',
  'wallet',
  'briefcase',
  'trending',
  'tag',
]);

export const accountSchema = z.strictObject({
  name: nameSchema,
  currency: currencySchema,
  openingBalance: z.int().min(-MAX_AMOUNT).max(MAX_AMOUNT),
  archived: z.boolean(),
  createdAt: timestampSchema,
});

export const categorySchema = z
  .strictObject({
    name: nameSchema,
    kind: categoryKindSchema,
    icon: categoryIconSchema,
    budget: z.strictObject({ amount: positiveAmountSchema, currency: currencySchema }).nullable(),
    createdAt: timestampSchema,
  })
  .refine((category) => category.kind === 'expense' || category.budget === null, {
    message: 'Seule une catégorie de dépense peut avoir un budget',
  });

const transactionBase = {
  accountId: idSchema,
  amount: positiveAmountSchema,
  date: daySchema,
  note: z.string().max(MAX_NOTE_LENGTH),
  createdAt: timestampSchema,
};

export const transactionSchema = z
  .discriminatedUnion('type', [
    z.strictObject({ type: z.literal('expense'), categoryId: idSchema, ...transactionBase }),
    z.strictObject({ type: z.literal('income'), categoryId: idSchema, ...transactionBase }),
    z.strictObject({ type: z.literal('transfer'), toAccountId: idSchema, ...transactionBase }),
  ])
  .refine((value) => value.type !== 'transfer' || value.accountId !== value.toAccountId, {
    message: 'Un virement relie deux comptes différents',
  });

const entityKindSchema = z.enum(['account', 'category', 'transaction']);

export const entityContentSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('account'), data: accountSchema }),
  z.strictObject({ kind: z.literal('category'), data: categorySchema }),
  z.strictObject({ kind: z.literal('transaction'), data: transactionSchema }),
]);

export const conflictReasonSchema = z.enum([
  'concurrent-edit',
  'deleted-elsewhere',
  'account-missing',
  'category-missing',
  'account-in-use',
  'category-in-use',
  'data-replaced',
  'invalid-change',
]);

export const conflictSchema = z.strictObject({
  recordId: idSchema,
  reason: conflictReasonSchema,
  // null : la modification écartée était une suppression.
  discarded: entityContentSchema.nullable(),
  kept: entityContentSchema.nullable(),
  createdAt: timestampSchema,
});

const envelope = { id: idSchema, version: idSchema, updatedAt: timestampSchema };
const liveEnvelope = { ...envelope, deleted: z.literal(false) };

const accountRecordSchema = z.strictObject({
  ...liveEnvelope,
  kind: z.literal('account'),
  data: accountSchema,
});
const categoryRecordSchema = z.strictObject({
  ...liveEnvelope,
  kind: z.literal('category'),
  data: categorySchema,
});
const transactionRecordSchema = z.strictObject({
  ...liveEnvelope,
  kind: z.literal('transaction'),
  data: transactionSchema,
});
const conflictRecordSchema = z.strictObject({
  ...liveEnvelope,
  kind: z.literal('conflict'),
  data: conflictSchema,
});
const tombstoneSchema = z.strictObject({
  ...envelope,
  deleted: z.literal(true),
  kind: z.enum(['account', 'category', 'transaction', 'conflict']),
});

export const liveRecordSchema = z.discriminatedUnion('kind', [
  accountRecordSchema,
  categoryRecordSchema,
  transactionRecordSchema,
  conflictRecordSchema,
]);
export const storedRecordSchema = z.union([liveRecordSchema, tombstoneSchema]);

const identified = { id: importedIdSchema };
export const datasetSchema = z.strictObject({
  accounts: z.array(z.strictObject({ ...identified, data: accountSchema })),
  categories: z.array(z.strictObject({ ...identified, data: categorySchema })),
  transactions: z.array(z.strictObject({ ...identified, data: transactionSchema })),
});

const mutationBase = {
  mutationId: idSchema,
  // null : l'appareil n'avait encore jamais synchronisé.
  epoch: idSchema.nullable(),
  updatedAt: timestampSchema,
};

export const upsertMutationSchema = z.strictObject({
  ...mutationBase,
  type: z.literal('upsert'),
  recordId: idSchema,
  baseVersion: idSchema.nullable(),
  content: entityContentSchema,
});
export const deleteMutationSchema = z.strictObject({
  ...mutationBase,
  type: z.literal('delete'),
  recordId: idSchema,
  baseVersion: idSchema.nullable(),
  kind: z.enum(['account', 'category', 'transaction', 'conflict']),
});
export const replaceMutationSchema = z.strictObject({
  ...mutationBase,
  type: z.literal('replace'),
  // Dernière révision connue de l'appareil : tout ce qui est plus récent lui était inconnu.
  knownRevision: z.int().nonnegative(),
  // Modifications de cet appareil encore en file au moment du remplacement.
  supersededVersions: z.array(idSchema),
  dataset: datasetSchema,
});
export const mutationSchema = z.discriminatedUnion('type', [
  upsertMutationSchema,
  deleteMutationSchema,
  replaceMutationSchema,
]);

export const syncRequestSchema = z.strictObject({
  databaseId: idSchema.nullable(),
  epoch: idSchema.nullable(),
  revision: z.int().nonnegative(),
  mutations: z.array(mutationSchema).max(MAX_MUTATIONS_PER_REQUEST),
});

const timeZoneSchema = z.string().refine(isTimeZone, 'Fuseau horaire inconnu');

export const syncResponseSchema = z.discriminatedUnion('status', [
  z.strictObject({
    status: z.literal('ok'),
    databaseId: idSchema,
    epoch: idSchema,
    revision: z.int().nonnegative(),
    // true : « records » est l'état complet et remplace tout l'état local.
    isFullState: z.boolean(),
    records: z.array(storedRecordSchema),
    // Éléments envoyés par l'appareil mais refusés, inconnus du serveur.
    missingRecordIds: z.array(idSchema),
    acknowledgedMutationIds: z.array(idSchema),
    timeZone: timeZoneSchema,
    serverTime: timestampSchema,
  }),
  z.strictObject({
    status: z.literal('unknown-database'),
    databaseId: idSchema,
  }),
]);

export const backupFileSchema = z.strictObject({
  application: z.literal('pocketbook'),
  formatVersion: z.literal(1),
  exportedAt: z.string(),
  data: datasetSchema,
});

export type CategoryKind = z.infer<typeof categoryKindSchema>;
export type CategoryIcon = z.infer<typeof categoryIconSchema>;
export type Account = z.infer<typeof accountSchema>;
export type Category = z.infer<typeof categorySchema>;
export type Transaction = z.infer<typeof transactionSchema>;
export type EntityKind = z.infer<typeof entityKindSchema>;
export type EntityContent = z.infer<typeof entityContentSchema>;
export type ConflictReason = z.infer<typeof conflictReasonSchema>;
export type Conflict = z.infer<typeof conflictSchema>;
export type LiveRecord = z.infer<typeof liveRecordSchema>;
export type StoredRecord = z.infer<typeof storedRecordSchema>;
export type Dataset = z.infer<typeof datasetSchema>;
export type UpsertMutation = z.infer<typeof upsertMutationSchema>;
export type DeleteMutation = z.infer<typeof deleteMutationSchema>;
export type ReplaceMutation = z.infer<typeof replaceMutationSchema>;
export type Mutation = z.infer<typeof mutationSchema>;
export type SyncRequest = z.infer<typeof syncRequestSchema>;
export type SyncResponse = z.infer<typeof syncResponseSchema>;
export type BackupFile = z.infer<typeof backupFileSchema>;

export type Identified<Data> = { id: string; data: Data };
export type AccountItem = Identified<Account>;
export type CategoryItem = Identified<Category>;
export type TransactionItem = Identified<Transaction>;
export type ConflictItem = Identified<Conflict>;
