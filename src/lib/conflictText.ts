import { formatFrenchDate } from '../../shared/dates.ts';
import { formatAmount } from '../../shared/money.ts';
import type {
  AccountItem,
  CategoryItem,
  ConflictReason,
  EntityContent,
} from '../../shared/schemas.ts';

export function describeReason(reason: ConflictReason): string {
  if (reason === 'concurrent-edit') {
    return 'Modifié sur deux appareils : la version la plus récente a été gardée.';
  }
  if (reason === 'deleted-elsewhere') {
    return 'Modifié sur un appareil, supprimé sur un autre : la suppression l’emporte.';
  }
  if (reason === 'account-missing') {
    return 'Le compte de cette opération a été supprimé sur un autre appareil.';
  }
  if (reason === 'category-missing') {
    return 'La catégorie a été supprimée ailleurs : l’opération est rangée dans « Autres ».';
  }
  if (reason === 'account-in-use') {
    return 'Suppression changée en archivage : ce compte a reçu des opérations d’un autre appareil.';
  }
  if (reason === 'category-in-use') {
    return 'Suppression refusée : cette catégorie est utilisée depuis un autre appareil.';
  }
  if (reason === 'data-replaced') {
    return 'Les données ont été effacées ou remplacées par un import avant l’envoi de cette modification.';
  }
  return 'Modification incompatible avec les données actuelles.';
}

export function describeContent(
  content: EntityContent | null,
  accounts: AccountItem[],
  categories: CategoryItem[],
): string {
  if (content === null) {
    return 'suppression';
  }
  if (content.kind === 'account') {
    const { name, currency, openingBalance, archived } = content.data;
    const archivedText = archived ? ', archivé' : '';
    return `compte « ${name} », départ ${formatAmount(openingBalance, currency)}${archivedText}`;
  }
  if (content.kind === 'category') {
    const { name, budget } = content.data;
    const budgetText = budget ? `, budget ${formatAmount(budget.amount, budget.currency)}` : '';
    return `catégorie « ${name} »${budgetText}`;
  }

  const transaction = content.data;
  const account = accounts.find(({ id }) => id === transaction.accountId)?.data;
  // Compte disparu : sa devise est inconnue, afficher un montant brut serait trompeur.
  const amountText = account
    ? formatAmount(transaction.amount, account.currency)
    : `${transaction.amount} (plus petite unité, compte supprimé)`;
  let subject = 'virement';
  if (transaction.type !== 'transfer') {
    const category = categories.find(({ id }) => id === transaction.categoryId)?.data;
    subject = category?.name ?? 'catégorie supprimée';
  }
  const noteText = transaction.note ? `, « ${transaction.note} »` : '';
  return `${subject}, ${amountText}, le ${formatFrenchDate(transaction.date)}${noteText}`;
}
