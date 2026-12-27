import { ChevronLeft, ChevronRight } from 'lucide-react';
import { formatMonth, monthOf, shiftMonth } from '../../shared/dates.ts';
import { useAppData } from '../data/AppData.tsx';
import { useInterface } from './Interface.tsx';
import { IconButton } from './ui.tsx';

export function MonthNavigator() {
  const { today } = useAppData();
  const { month, setMonth } = useInterface();
  const currentMonth = monthOf(today);
  return (
    <div className="flex items-center gap-1">
      {month !== currentMonth ? (
        <button
          type="button"
          onClick={() => setMonth(currentMonth)}
          className="min-h-11 rounded-xl px-3 text-sm font-semibold text-accent hover:bg-accent-soft"
        >
          Ce mois-ci
        </button>
      ) : null}
      <div className="flex items-center rounded-xl border border-line bg-surface">
        <IconButton label="Mois précédent" onClick={() => setMonth(shiftMonth(month, -1))}>
          <ChevronLeft className="size-5" />
        </IconButton>
        <p
          aria-live="polite"
          className="min-w-34 text-center text-sm font-semibold first-letter:uppercase"
        >
          {formatMonth(month)}
        </p>
        <IconButton label="Mois suivant" onClick={() => setMonth(shiftMonth(month, 1))}>
          <ChevronRight className="size-5" />
        </IconButton>
      </div>
    </div>
  );
}
