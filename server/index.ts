import { mkdirSync } from 'node:fs'
import { serve } from '@hono/node-server'
import { isValidTimeZone } from '../shared/dates'
import { createApp } from './app'
import { createStore } from './store'

const port = Number(process.env.SERVER_PORT)
if (!Number.isInteger(port) || port <= 0) {
  throw new Error('SERVER_PORT absent ou invalide dans .env')
}

// Fuseau de référence : celui de la machine, sauf surcharge explicite par APP_TIME_ZONE.
const machineTimeZone = Intl.DateTimeFormat().resolvedOptions().timeZone
const override = process.env.APP_TIME_ZONE
let timeZone = machineTimeZone
if (override !== undefined && override !== '') {
  if (!isValidTimeZone(override)) {
    throw new Error(`APP_TIME_ZONE invalide : ${override}`)
  }
  timeZone = override
}

mkdirSync('data', { recursive: true })
const store = createStore('data/pocketbook.sqlite')
const app = createApp(store, timeZone)

serve({ fetch: app.fetch, port }, (info) => {
  console.log(`Serveur Pocketbook sur le port ${info.port}, fuseau de référence ${timeZone}`)
})
