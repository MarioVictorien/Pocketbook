import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { registerSW } from 'virtual:pwa-register'
import { App } from './App'
import { loadClientState } from './data/db'
import { startSyncEngine } from './sync/engine'
import './index.css'

const root = document.getElementById('root')
if (root === null) {
  throw new Error('Élément racine #root introuvable')
}

// Le service worker met l'application en cache : elle se rouvre même sans réseau.
registerSW({ immediate: true })

void loadClientState().then(() => {
  startSyncEngine()
})

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
