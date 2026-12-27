import { Pencil, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { findCategoryDeletionBlock, isCategoryUsedByTransaction } from '../../shared/integrity.ts';
import { formatAmount } from '../../shared/money.ts';
import type { Category, CategoryKind } from '../../shared/schemas.ts';
import { CategoryForm } from '../components/CategoryForm.tsx';
import { CategoryIcon } from '../components/CategoryIcon.tsx';
import {
  Button,
  Card,
  CardTitle,
  ConfirmDialog,
  IconButton,
  PageHeader,
} from '../components/ui.tsx';
import { useAppData, type Versioned } from '../data/AppData.tsx';
import { deleteRecord } from '../data/repository.ts';
import { runAction } from '../lib/runAction.ts';

export function CategoriesPage() {
  return (
    <>
      <PageHeader title="Catégories et budgets" />
      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
        <CategoryGroup title="Dépenses" kind="expense" />
        <CategoryGroup title="Revenus" kind="income" />
      </div>
    </>
  );
}

function CategoryGroup({ title, kind }: { title: string; kind: CategoryKind }) {
  const { categories } = useAppData();
  const [isFormOpen, setIsFormOpen] = useState(false);
  return (
    <Card>
      <CardTitle
        action={
          <Button
            onClick={() => setIsFormOpen(true)}
            aria-label={
              kind === 'expense'
                ? 'Ajouter une catégorie de dépense'
                : 'Ajouter une catégorie de revenu'
            }
          >
            <Plus className="size-4" />
            Ajouter
          </Button>
        }
      >
        {title}
      </CardTitle>
      <ul className="divide-y divide-line">
        {categories
          .filter(({ data }) => data.kind === kind)
          .map((item) => (
            <CategoryRow key={item.id} item={item} />
          ))}
      </ul>
      {isFormOpen ? (
        <CategoryForm item={null} kind={kind} onClose={() => setIsFormOpen(false)} />
      ) : null}
    </Card>
  );
}

function CategoryRow({ item }: { item: Versioned<Category> }) {
  const { transactions, database } = useAppData();
  const [openDialog, setOpenDialog] = useState<'edit' | 'delete' | null>(null);
  const { name, icon, budget, kind } = item.data;
  const isUsed = isCategoryUsedByTransaction(item.id, transactions);
  const deletionBlock = findCategoryDeletionBlock(item.id, item.data, isUsed);

  let deletionHint = '';
  if (deletionBlock === 'budget') {
    deletionHint = 'Retirez le budget pour pouvoir supprimer';
  } else if (deletionBlock === 'transactions') {
    deletionHint = 'Utilisée par des opérations';
  } else if (deletionBlock === 'protected') {
    deletionHint = 'Catégorie indispensable';
  }

  const remove = async () => {
    const isDeleted = await runAction('La catégorie n’a pas pu être supprimée.', () =>
      deleteRecord(database, item.id),
    );
    if (isDeleted) {
      toast.success(`« ${name} » supprimée`);
    }
  };

  return (
    <li className="flex items-center gap-3 py-1.5">
      <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-sunken text-muted">
        <CategoryIcon icon={icon} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium">{name}</span>
        {budget ? (
          <span className="amount block text-xs text-muted">
            Budget : {formatAmount(budget.amount, budget.currency)} par mois
          </span>
        ) : null}
        {deletionHint ? <span className="block text-xs text-muted">{deletionHint}</span> : null}
      </span>
      <span className="flex">
        <IconButton label={`Modifier ${name}`} onClick={() => setOpenDialog('edit')}>
          <Pencil className="size-4" />
        </IconButton>
        {deletionBlock === null ? (
          <IconButton label={`Supprimer ${name}`} onClick={() => setOpenDialog('delete')}>
            <Trash2 className="size-4" />
          </IconButton>
        ) : (
          <span className="size-11" />
        )}
      </span>
      {openDialog === 'edit' ? (
        <CategoryForm item={item} kind={kind} onClose={() => setOpenDialog(null)} />
      ) : null}
      {openDialog === 'delete' ? (
        <ConfirmDialog
          title={`Supprimer « ${name} » ?`}
          description="Cette catégorie n’est pas utilisée. Elle disparaîtra de tous vos appareils."
          confirmLabel="Supprimer"
          onConfirm={remove}
          onClose={() => setOpenDialog(null)}
        />
      ) : null}
    </li>
  );
}
