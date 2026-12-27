import clsx from 'clsx';
import { useState } from 'react';
import { daysInMonth, formatFrenchDate, weekdayName, type IsoMonth } from '../../shared/dates.ts';
import { spendingByCategory, spendingByDay, wholePercentage } from '../../shared/finance.ts';
import { formatAmount, type Currency } from '../../shared/money.ts';
import { useAppData } from '../data/AppData.tsx';
import { CategoryIcon } from './CategoryIcon.tsx';

type SpendingChartProps = { month: IsoMonth; currency: Currency };

export function CategoryChart({ month, currency }: SpendingChartProps) {
  const { accounts, transactions, categories } = useAppData();
  const spending = spendingByCategory(accounts, transactions, month, currency);
  const total = spending.reduce((sum, entry) => sum + entry.amount, 0);
  const largestAmount = spending[0]?.amount ?? 0;
  return (
    <ul className="space-y-3">
      {spending.map(({ categoryId, amount }) => {
        const category = categories.find(({ id }) => id === categoryId)?.data;
        return (
          <li key={categoryId}>
            <div className="mb-1 flex items-center gap-2 text-sm">
              <CategoryIcon icon={category?.icon ?? 'tag'} className="size-4 shrink-0 text-muted" />
              <span className="min-w-0 flex-1 truncate">
                {category?.name ?? 'Catégorie inconnue'}
              </span>
              <span className="amount font-semibold">{formatAmount(amount, currency)}</span>
              <span className="amount w-10 text-right text-xs text-muted">
                {wholePercentage(amount, total)} %
              </span>
            </div>
            <div aria-hidden="true" className="h-2 rounded-full bg-sunken">
              <div
                className="h-full min-w-1 rounded-full bg-accent transition-[width] duration-300 ease-out-strong"
                style={{ width: `${wholePercentage(amount, largestAmount)}%` }}
              />
            </div>
          </li>
        );
      })}
    </ul>
  );
}

function dayOf(month: IsoMonth, index: number): string {
  return `${month}-${String(index + 1).padStart(2, '0')}`;
}

export function DailyChart({ month, currency }: SpendingChartProps) {
  const { accounts, transactions } = useAppData();
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);
  const amounts = spendingByDay(accounts, transactions, month, currency, daysInMonth(month));
  const largestAmount = Math.max(...amounts);
  const shownIndex = hoveredIndex ?? amounts.indexOf(largestAmount);
  const shownDay = dayOf(month, shownIndex);
  return (
    <figure>
      <figcaption className="mb-3 text-sm">
        <span className="text-muted">
          {hoveredIndex === null ? 'Jour le plus dépensier : ' : ''}
          {weekdayName(shownDay)} {formatFrenchDate(shownDay)}
        </span>{' '}
        <span className="amount font-semibold">
          {formatAmount(amounts[shownIndex] ?? 0, currency)}
        </span>
      </figcaption>
      <div
        aria-hidden="true"
        className="flex h-36 border-b border-line"
        onPointerLeave={() => setHoveredIndex(null)}
      >
        {amounts.map((amount, index) => (
          <div
            key={dayOf(month, index)}
            className="flex h-full flex-1 items-end px-px"
            onPointerEnter={() => setHoveredIndex(index)}
            onPointerDown={() => setHoveredIndex(index)}
          >
            <div
              className={clsx(
                'w-full rounded-t-[4px] transition-colors',
                amount > 0 ? 'min-h-1 bg-accent' : '',
                hoveredIndex !== null && hoveredIndex !== index && 'opacity-45',
              )}
              style={{ height: `${wholePercentage(amount, largestAmount)}%` }}
            />
          </div>
        ))}
      </div>
      <div aria-hidden="true" className="amount mt-1.5 flex justify-between text-xs text-muted">
        <span>1</span>
        <span>{Math.ceil(amounts.length / 2)}</span>
        <span>{amounts.length}</span>
      </div>
      <table className="sr-only">
        <caption>Dépenses par jour</caption>
        <thead>
          <tr>
            <th scope="col">Jour</th>
            <th scope="col">Dépenses</th>
          </tr>
        </thead>
        <tbody>
          {amounts.map((amount, index) =>
            amount > 0 ? (
              <tr key={dayOf(month, index)}>
                <th scope="row">{formatFrenchDate(dayOf(month, index))}</th>
                <td>{formatAmount(amount, currency)}</td>
              </tr>
            ) : null,
          )}
        </tbody>
      </table>
    </figure>
  );
}
