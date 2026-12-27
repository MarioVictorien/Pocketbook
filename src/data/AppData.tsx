import { useLiveQuery } from 'dexie-react-hooks';
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import { todayInTimeZone, type IsoDay } from '../../shared/dates.ts';
import { isProtectedCategory } from '../../shared/defaultCategories.ts';
import { computeBalances } from '../../shared/finance.ts';
import type {
  Account,
  Category,
  Conflict,
  Identified,
  StoredRecord,
  Transaction,
} from '../../shared/schemas.ts';
import type { SyncScheduler } from '../sync/syncScheduler.ts';
import type { SyncOutcome } from '../sync/syncStatus.ts';
import { readMeta, readRecords, type PocketbookDatabase } from './database.ts';

export type Versioned<Data> = Identified<Data> & { version: string };

export type AppData = {
  database: PocketbookDatabase;
  accounts: Versioned<Account>[];
  categories: Versioned<Category>[];
  transactions: Versioned<Transaction>[];
  conflicts: Versioned<Conflict>[];
  balances: Map<string, number>;
  today: IsoDay;
  timeZone: string;
  isTimeZoneFromServer: boolean;
  pendingCount: number;
  unreadableCount: number;
  syncOutcome: SyncOutcome;
  requestSync: () => void;
};

const AppDataContext = createContext<AppData | null>(null);

export function useAppData(): AppData {
  const appData = useContext(AppDataContext);
  if (!appData) {
    throw new Error('useAppData doit être appelé dans AppDataProvider');
  }
  return appData;
}

function sortRecords(records: StoredRecord[]) {
  const accounts: Versioned<Account>[] = [];
  const categories: Versioned<Category>[] = [];
  const transactions: Versioned<Transaction>[] = [];
  const conflicts: Versioned<Conflict>[] = [];
  for (const record of records) {
    if (record.deleted) {
      continue;
    }
    const { id, version } = record;
    if (record.kind === 'account') {
      accounts.push({ id, version, data: record.data });
    } else if (record.kind === 'category') {
      categories.push({ id, version, data: record.data });
    } else if (record.kind === 'transaction') {
      transactions.push({ id, version, data: record.data });
    } else {
      conflicts.push({ id, version, data: record.data });
    }
  }
  accounts.sort((left, right) => left.data.createdAt - right.data.createdAt);
  // Les catégories « Autres » ferment la liste : ce sont les choix par défaut, pas les premiers.
  categories.sort(
    (left, right) =>
      Number(isProtectedCategory(left.id)) - Number(isProtectedCategory(right.id)) ||
      left.data.name.localeCompare(right.data.name, 'fr'),
  );
  conflicts.sort((left, right) => right.data.createdAt - left.data.createdAt);
  return { accounts, categories, transactions, conflicts };
}

function useCurrentTime(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const interval = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(interval);
  }, []);
  return now;
}

type AppDataProviderProps = {
  database: PocketbookDatabase;
  scheduler: SyncScheduler;
  children: ReactNode;
};

export function AppDataProvider({ database, scheduler, children }: AppDataProviderProps) {
  const localRecords = useLiveQuery(() => readRecords(database), [database]);
  const pendingCount = useLiveQuery(() => database.outbox.count(), [database]);
  const meta = useLiveQuery(() => readMeta(database), [database]);
  const syncOutcome = useSyncExternalStore(scheduler.subscribe, scheduler.getOutcome);
  const now = useCurrentTime();

  useEffect(() => scheduler.start(), [scheduler]);

  useEffect(() => {
    if (pendingCount !== undefined && pendingCount > 0) {
      void scheduler.requestSync();
    }
  }, [pendingCount, scheduler]);

  const sortedRecords = useMemo(
    () => (localRecords ? sortRecords(localRecords.records) : null),
    [localRecords],
  );
  const balances = useMemo(
    () => computeBalances(sortedRecords?.accounts ?? [], sortedRecords?.transactions ?? []),
    [sortedRecords],
  );

  if (!localRecords || !sortedRecords || pendingCount === undefined || !meta) {
    return null;
  }

  const timeZone = meta.timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
  const appData: AppData = {
    database,
    ...sortedRecords,
    balances,
    today: todayInTimeZone(new Date(now.getTime() + meta.clockOffset), timeZone),
    timeZone,
    isTimeZoneFromServer: meta.timeZone !== null,
    pendingCount,
    unreadableCount: localRecords.unreadableCount,
    syncOutcome,
    requestSync: () => void scheduler.requestSync(),
  };
  return <AppDataContext value={appData}>{children}</AppDataContext>;
}
