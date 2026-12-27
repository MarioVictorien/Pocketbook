import { findDatasetProblem } from '../../shared/integrity.ts';
import { backupFileSchema, type BackupFile, type Dataset } from '../../shared/schemas.ts';

export function buildBackup(dataset: Dataset, exportedAt: Date): BackupFile {
  return {
    application: 'pocketbook',
    formatVersion: 1,
    exportedAt: exportedAt.toISOString(),
    data: {
      accounts: dataset.accounts.map(({ id, data }) => ({ id, data })),
      categories: dataset.categories.map(({ id, data }) => ({ id, data })),
      transactions: dataset.transactions.map(({ id, data }) => ({ id, data })),
    },
  };
}

export type BackupParseResult = { ok: true; backup: BackupFile } | { ok: false; error: string };

export function parseBackup(text: string): BackupParseResult {
  let content: unknown;
  try {
    content = JSON.parse(text);
  } catch {
    return { ok: false, error: 'Ce fichier n’est pas du JSON valide. Rien n’a été modifié.' };
  }
  const parsedBackup = backupFileSchema.safeParse(content);
  if (!parsedBackup.success) {
    return {
      ok: false,
      error: 'Ce fichier n’est pas une sauvegarde Pocketbook valide. Rien n’a été modifié.',
    };
  }
  const problem = findDatasetProblem(parsedBackup.data.data);
  if (problem) {
    return { ok: false, error: `${problem} Rien n’a été modifié.` };
  }
  return { ok: true, backup: parsedBackup.data };
}
