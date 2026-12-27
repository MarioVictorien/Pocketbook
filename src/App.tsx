import { ChevronLeft, ChevronRight, LayoutDashboard, ListOrdered, Plus, Settings, Tags, Wallet } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { Toaster, toast } from 'sonner'
import { addMonths, formatMonthLabel, monthOf, todayInTimeZone } from '../shared/dates'
import type { Transaction } from '../shared/types'
import { useAppData } from './data/useAppData'
import { onSyncNotice } from './sync/engine'
import { AccountsView } from './ui/AccountsView'
import { CategoriesView } from './ui/CategoriesView'
import { DashboardView } from './ui/DashboardView'
import { Modal } from './ui/Modal'
import { SettingsView } from './ui/SettingsView'
import { SyncIndicator } from './ui/SyncIndicator'
import { TransactionForm } from './ui/TransactionForm'
import { TransactionsView } from './ui/TransactionsView'

type Tab = 'transactions' | 'dashboard' | 'accounts' | 'categories' | 'settings'

const TABS: Array<{ id: Tab; label: string; icon: ReactNode }> = [
  { id: 'transactions', label: 'Opérations', icon: <ListOrdered size={18} aria-hidden /> },
  { id: 'dashboard', label: 'Tableau de bord', icon: <LayoutDashboard size={18} aria-hidden /> },
  { id: 'accounts', label: 'Comptes', icon: <Wallet size={18} aria-hidden /> },
  { id: 'categories', label: 'Catégories', icon: <Tags size={18} aria-hidden /> },
  { id: 'settings', label: 'Réglages', icon: <Settings size={18} aria-hidden /> },
]

export function App() {
  const data = useAppData()
  const [tab, setTab] = useState<Tab>('transactions')
  const [month, setMonth] = useState<string | null>(null)
  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<Transaction | null>(null)
  const [dark, setDark] = useState(() => document.documentElement.classList.contains('dark'))

  useEffect(() => onSyncNotice((message) => toast.warning(message, { duration: 12000 })), [])

  useEffect(() => {
    function handleKey(event: KeyboardEvent) {
      const target = event.target
      const typing = target instanceof HTMLElement && (target.tagName === 'INPUT' || target.tagName === 'SELECT' || target.tagName === 'TEXTAREA')
      if (event.key === 'n' && !typing && !event.ctrlKey && !event.metaKey && !event.altKey) {
        event.preventDefault()
        setEditing(null)
        setFormOpen(true)
      }
    }
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  }, [])

  function toggleTheme() {
    const next = !dark
    setDark(next)
    document.documentElement.classList.toggle('dark', next)
    localStorage.setItem('pocketbook-theme', next ? 'dark' : 'light')
  }

  if (data === undefined) {
    return <div className="flex min-h-screen items-center justify-center text-muted">Chargement…</div>
  }

  const currentMonth = month ?? monthOf(todayInTimeZone(data.timeZone, new Date()))
  const showMonth = tab === 'transactions' || tab === 'dashboard'

  function openNew() {
    setEditing(null)
    setFormOpen(true)
  }

  return (
    <div className="min-h-screen pb-24 lg:pb-8">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50 focus:rounded-lg focus:bg-surface focus:px-3 focus:py-2">
        Aller au contenu
      </a>
      <header className="sticky top-0 z-20 border-b border-line bg-bg/85 backdrop-blur">
        <div className="mx-auto flex max-w-5xl items-center gap-3 px-4 py-3">
          <div className="flex items-center gap-2">
            <img src="/favicon.svg" alt="" className="size-8" />
            <h1 className="text-lg font-bold tracking-tight">Pocketbook</h1>
          </div>
          <nav aria-label="Sections" className="ml-6 hidden gap-1 lg:flex">
            {TABS.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                aria-current={tab === item.id ? 'page' : undefined}
                className={`inline-flex items-center gap-2 rounded-lg px-3 py-1.5 text-sm font-medium ${tab === item.id ? 'bg-accent-soft text-accent' : 'text-muted hover:bg-surface-2 hover:text-fg'}`}
              >
                {item.icon}
                {item.label}
              </button>
            ))}
          </nav>
          <div className="ml-auto">
            <SyncIndicator />
          </div>
        </div>
      </header>

      <main id="main" className="mx-auto max-w-5xl space-y-4 px-4 py-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-2xl font-bold">{TABS.find((item) => item.id === tab)?.label}</h2>
          {showMonth && (
            <div className="flex items-center gap-1 rounded-xl border border-line bg-surface p-1">
              <button type="button" className="rounded-lg p-1.5 hover:bg-surface-2" onClick={() => setMonth(addMonths(currentMonth, -1))} aria-label="Mois précédent">
                <ChevronLeft size={18} aria-hidden />
              </button>
              <span className="min-w-36 text-center text-sm font-semibold capitalize" aria-live="polite">
                {formatMonthLabel(currentMonth)}
              </span>
              <button type="button" className="rounded-lg p-1.5 hover:bg-surface-2" onClick={() => setMonth(addMonths(currentMonth, 1))} aria-label="Mois suivant">
                <ChevronRight size={18} aria-hidden />
              </button>
            </div>
          )}
          {tab === 'transactions' && (
            <button type="button" className="btn btn-primary hidden lg:inline-flex" onClick={openNew} title="Raccourci : touche N">
              <Plus size={16} aria-hidden /> Nouvelle opération
            </button>
          )}
        </div>

        {tab === 'transactions' && (
          <TransactionsView
            data={data}
            month={currentMonth}
            onAdd={openNew}
            onEdit={(transaction) => {
              setEditing(transaction)
              setFormOpen(true)
            }}
          />
        )}
        {tab === 'dashboard' && <DashboardView data={data} month={currentMonth} />}
        {tab === 'accounts' && <AccountsView data={data} />}
        {tab === 'categories' && <CategoriesView data={data} />}
        {tab === 'settings' && <SettingsView data={data} dark={dark} onToggleTheme={toggleTheme} />}
      </main>

      <button
        type="button"
        onClick={openNew}
        aria-label="Nouvelle opération"
        className="fixed right-4 bottom-20 z-30 flex size-14 items-center justify-center rounded-full bg-accent text-accent-fg shadow-lg lg:hidden"
      >
        <Plus size={26} aria-hidden />
      </button>

      <nav aria-label="Sections" className="fixed inset-x-0 bottom-0 z-20 grid grid-cols-5 border-t border-line bg-surface/95 backdrop-blur lg:hidden">
        {TABS.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            aria-current={tab === item.id ? 'page' : undefined}
            className={`flex flex-col items-center gap-0.5 py-2 text-[11px] font-medium ${tab === item.id ? 'text-accent' : 'text-muted'}`}
          >
            {item.icon}
            <span className="truncate">{item.id === 'dashboard' ? 'Bilan' : item.label}</span>
          </button>
        ))}
      </nav>

      <Modal open={formOpen} title={editing === null ? 'Nouvelle opération' : 'Modifier l’opération'} onClose={() => setFormOpen(false)}>
        <TransactionForm key={editing?.id ?? 'new'} data={data} editing={editing} onDone={() => setFormOpen(false)} />
      </Modal>

      <Toaster position="top-center" richColors closeButton theme={dark ? 'dark' : 'light'} />
    </div>
  )
}
