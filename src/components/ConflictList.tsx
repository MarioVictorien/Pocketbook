import { Undo2 } from 'lucide-react';
import { toast } from 'sonner';
import type { Conflict } from '../../shared/schemas.ts';
import { useAppData, type Versioned } from '../data/AppData.tsx';
import { createRecord, deleteRecord, updateRecord } from '../data/repository.ts';
import { describeContent, describeReason } from '../lib/conflictText.ts';
import { runAction } from '../lib/runAction.ts';
import { useInterface } from './Interface.tsx';
import { Button } from './ui.tsx';

export function ConflictList() {
  const { conflicts, database } = useAppData();
  const dismissAll = () =>
    runAction('Le journal n’a pas pu être vidé.', async () => {
      for (const conflict of conflicts) {
        await deleteRecord(database, conflict.id);
      }
    });
  if (conflicts.length === 0) {
    return (
      <p className="text-sm text-muted">
        Rien à signaler. Si deux appareils modifient le même élément, la version écartée apparaîtra
        ici et pourra être reprise.
      </p>
    );
  }
  return (
    <>
      <ul className="divide-y divide-line">
        {conflicts.map((conflict) => (
          <ConflictRow key={conflict.id} conflict={conflict} />
        ))}
      </ul>
      {conflicts.length > 1 ? (
        <Button className="mt-3" onClick={() => void dismissAll()}>
          Tout marquer comme vu
        </Button>
      ) : null}
    </>
  );
}

function ConflictRow({ conflict }: { conflict: Versioned<Conflict> }) {
  const { accounts, categories, transactions, database } = useAppData();
  const { openTransactionForm } = useInterface();
  const { discarded, kept, reason, recordId } = conflict.data;

  const dismiss = () =>
    runAction('Le signalement n’a pas pu être retiré.', () => deleteRecord(database, conflict.id));

  const recover = async () => {
    if (!discarded) {
      return;
    }
    if (discarded.kind === 'transaction') {
      openTransactionForm({
        mode: 'recover',
        item: transactions.find(({ id }) => id === recordId) ?? null,
        transaction: discarded.data,
        onSaved: () => void dismiss(),
      });
      return;
    }
    const existing = [...accounts, ...categories].find(({ id }) => id === recordId);
    const isRecovered = await runAction('Cette version n’a pas pu être reprise.', () => {
      if (existing) {
        return updateRecord(database, recordId, existing.version, discarded);
      }
      return createRecord(database, discarded);
    });
    if (isRecovered) {
      await dismiss();
      toast.success('Version reprise');
    }
  };

  return (
    <li className="py-3 text-sm first:pt-0">
      <p className="font-medium">{describeReason(reason)}</p>
      <dl className="mt-1.5 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-muted">
        <dt>Écarté</dt>
        <dd className="text-ink">{describeContent(discarded, accounts, categories)}</dd>
        {kept ? (
          <>
            <dt>Gardé</dt>
            <dd className="text-ink">{describeContent(kept, accounts, categories)}</dd>
          </>
        ) : null}
      </dl>
      <div className="mt-2 flex flex-wrap gap-2">
        {discarded ? (
          <Button onClick={() => void recover()}>
            <Undo2 className="size-4" />
            Reprendre la version écartée
          </Button>
        ) : null}
        <Button variant="ghost" onClick={() => void dismiss()}>
          C’est vu
        </Button>
      </div>
    </li>
  );
}
