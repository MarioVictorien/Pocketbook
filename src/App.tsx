import clsx from 'clsx';
import {
  ChartPie,
  Plus,
  ReceiptText,
  Settings,
  Tags,
  TriangleAlert,
  Wallet,
  type LucideIcon,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, Navigate, NavLink, Route, Routes } from 'react-router';
import { toast, Toaster } from 'sonner';
import { monthOf, type IsoMonth } from '../shared/dates.ts';
import { AccountForm } from './components/AccountForm.tsx';
import {
  InterfaceContext,
  type InterfaceState,
  type TransactionFormTarget,
} from './components/Interface.tsx';
import { SyncIndicator } from './components/SyncIndicator.tsx';
import { TransactionForm } from './components/TransactionForm.tsx';
import { Button } from './components/ui.tsx';
import { useAppData } from './data/AppData.tsx';
import { plural } from './lib/plural.ts';
import { useTheme } from './lib/theme.ts';
import { AccountsPage } from './pages/AccountsPage.tsx';
import { CategoriesPage } from './pages/CategoriesPage.tsx';
import { DashboardPage } from './pages/DashboardPage.tsx';
import { SettingsPage } from './pages/SettingsPage.tsx';
import { TransactionsPage } from './pages/TransactionsPage.tsx';

const NAVIGATION: { path: string; label: string; shortLabel: string; icon: LucideIcon }[] = [
  { path: '/', label: 'Tableau de bord', shortLabel: 'Accueil', icon: ChartPie },
  { path: '/operations', label: 'Opérations', shortLabel: 'Opérations', icon: ReceiptText },
  { path: '/comptes', label: 'Comptes', shortLabel: 'Comptes', icon: Wallet },
  { path: '/categories', label: 'Catégories et budgets', shortLabel: 'Budgets', icon: Tags },
  { path: '/reglages', label: 'Réglages', shortLabel: 'Réglages', icon: Settings },
];

function isTypingTarget(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && target.closest('input, select, textarea') !== null;
}

export function App() {
  const { today } = useAppData();
  const { theme, isDark, chooseTheme } = useTheme();
  // null : suivre le mois courant, y compris quand il change pendant que l'app est ouverte.
  const [chosenMonth, setChosenMonth] = useState<IsoMonth | null>(null);
  const [formTarget, setFormTarget] = useState<TransactionFormTarget | null>(null);
  const [isAccountFormOpen, setIsAccountFormOpen] = useState(false);
  const month = chosenMonth ?? monthOf(today);
  const isDialogOpen = formTarget !== null || isAccountFormOpen;

  const interfaceState = useMemo<InterfaceState>(
    () => ({
      month,
      setMonth: setChosenMonth,
      openTransactionForm: setFormTarget,
      openAccountForm: () => setIsAccountFormOpen(true),
    }),
    [month],
  );

  useEffect(() => {
    const openOnShortcut = (event: KeyboardEvent) => {
      const hasModifier = event.ctrlKey || event.metaKey || event.altKey;
      const isAnyDialogOpen = document.querySelector('[role="dialog"], [role="alertdialog"]');
      if (event.key.toLowerCase() !== 'n' || hasModifier || isAnyDialogOpen) {
        return;
      }
      if (!isTypingTarget(event.target)) {
        event.preventDefault();
        setFormTarget({ mode: 'create' });
      }
    };
    window.addEventListener('keydown', openOnShortcut);
    return () => window.removeEventListener('keydown', openOnShortcut);
  }, []);

  return (
    <InterfaceContext value={interfaceState}>
      <a
        href="#content"
        className="sr-only z-50 rounded-xl bg-accent px-4 py-3 text-on-accent focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
      >
        Aller au contenu
      </a>
      <div className="mx-auto max-w-7xl lg:grid lg:grid-cols-[15rem_1fr]">
        <aside className="sticky top-0 hidden h-dvh flex-col border-r border-line p-4 lg:flex">
          <Brand />
          <Button
            variant="primary"
            className="mt-6 mb-4 justify-between px-3 whitespace-nowrap"
            onClick={() => setFormTarget({ mode: 'create' })}
          >
            <span className="inline-flex items-center gap-2">
              <Plus className="size-4" />
              Nouvelle opération
            </span>
            <kbd className="rounded-md border border-current/30 px-1.5 text-xs">N</kbd>
          </Button>
          <nav aria-label="Navigation principale" className="space-y-1">
            {NAVIGATION.map(({ path, label, icon: Icon }) => (
              <NavLink
                key={path}
                to={path}
                end={path === '/'}
                className={({ isActive }) =>
                  clsx(
                    'flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm font-medium transition',
                    isActive
                      ? 'bg-accent-soft font-semibold text-accent'
                      : 'text-muted hover:bg-sunken hover:text-ink',
                  )
                }
              >
                <Icon aria-hidden="true" className="size-5" />
                {label}
              </NavLink>
            ))}
          </nav>
          <div className="mt-auto">
            <SyncIndicator />
          </div>
        </aside>

        <div className="min-w-0">
          <div className="sticky top-0 z-20 flex items-center justify-between border-b border-line bg-canvas/90 px-4 py-1.5 backdrop-blur lg:hidden">
            <Brand />
            <SyncIndicator />
          </div>
          <main
            id="content"
            tabIndex={-1}
            className="px-4 pt-5 pb-32 outline-none sm:px-6 lg:px-8 lg:py-8"
          >
            <Notices />
            <Routes>
              <Route path="/" element={<DashboardPage />} />
              <Route path="/operations" element={<TransactionsPage />} />
              <Route path="/comptes" element={<AccountsPage />} />
              <Route path="/categories" element={<CategoriesPage />} />
              <Route
                path="/reglages"
                element={<SettingsPage theme={theme} onThemeChange={chooseTheme} />}
              />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </main>
        </div>
      </div>

      <button
        type="button"
        aria-label="Nouvelle opération"
        onClick={() => setFormTarget({ mode: 'create' })}
        className="fixed right-4 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-30 grid size-14 place-items-center rounded-2xl bg-accent text-on-accent shadow-lg transition active:scale-95 lg:hidden"
      >
        <Plus className="size-6" />
      </button>
      <nav
        aria-label="Navigation principale"
        className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] lg:hidden"
      >
        {NAVIGATION.map(({ path, shortLabel, icon: Icon }) => (
          <NavLink
            key={path}
            to={path}
            end={path === '/'}
            className={({ isActive }) =>
              clsx(
                'flex min-h-16 flex-col items-center justify-center gap-1 text-[0.7rem] font-medium',
                isActive ? 'text-accent' : 'text-muted',
              )
            }
          >
            <Icon aria-hidden="true" className="size-5" />
            {shortLabel}
          </NavLink>
        ))}
      </nav>

      {formTarget ? (
        <TransactionForm target={formTarget} onClose={() => setFormTarget(null)} />
      ) : null}
      {isAccountFormOpen ? (
        <AccountForm item={null} onClose={() => setIsAccountFormOpen(false)} />
      ) : null}
      <Toaster
        theme={isDark ? 'dark' : 'light'}
        position={isDialogOpen ? 'top-center' : 'bottom-center'}
        mobileOffset={{ bottom: '6rem' }}
        richColors
        style={{ fontFamily: 'inherit' }}
        closeButton
        containerAriaLabel="Notifications"
      />
    </InterfaceContext>
  );
}

function Brand() {
  return (
    <Link to="/" className="flex items-center gap-2.5 rounded-lg text-lg font-bold tracking-tight">
      <img src="/icon.svg" alt="" className="size-8" />
      Pocketbook
    </Link>
  );
}

function Notices() {
  const { conflicts, unreadableCount } = useAppData();
  const previousConflictCount = useRef(conflicts.length);

  useEffect(() => {
    if (conflicts.length > previousConflictCount.current) {
      toast.warning('Une modification a été écartée pendant la synchronisation', {
        description: 'Elle est conservée dans les réglages.',
      });
    }
    previousConflictCount.current = conflicts.length;
  }, [conflicts.length]);

  return (
    <>
      {conflicts.length > 0 ? (
        <NoticeBanner>
          <span className="flex-1">
            {plural(conflicts.length, 'modification écartée', 'modifications écartées')} pendant la
            synchronisation.
          </span>
          <Link to="/reglages" className="font-semibold underline underline-offset-2">
            Examiner
          </Link>
        </NoticeBanner>
      ) : null}
      {unreadableCount > 0 ? (
        <NoticeBanner>
          {plural(unreadableCount, 'enregistrement illisible', 'enregistrements illisibles')} sur
          cet appareil, sans effet sur les calculs.
        </NoticeBanner>
      ) : null}
    </>
  );
}

function NoticeBanner({ children }: { children: React.ReactNode }) {
  return (
    <div className="mb-4 flex items-center gap-3 rounded-2xl bg-warning-soft px-4 py-3 text-sm text-warning">
      <TriangleAlert aria-hidden="true" className="size-5 shrink-0" />
      {children}
    </div>
  );
}
