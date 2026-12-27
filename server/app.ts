import { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import type { z } from 'zod'
import { resetRequestSchema, syncRequestSchema } from '../shared/schemas'
import type { ResetResponse, SyncResponse } from '../shared/types'
import type { SyncStore } from './store'

const MAX_BODY_BYTES = 20 * 1024 * 1024

function describeIssues(error: z.ZodError): string {
  return error.issues
    .slice(0, 5)
    .map((issue) => `${issue.path.join('.') || 'corps'} : ${issue.message}`)
    .join(' ; ')
}

async function readJson(request: Request): Promise<{ ok: true; value: unknown } | { ok: false }> {
  try {
    return { ok: true, value: await request.json() }
  } catch {
    return { ok: false }
  }
}

export function createApp(store: SyncStore, timeZone: string): Hono {
  const app = new Hono()

  app.use('/api/*', bodyLimit({ maxSize: MAX_BODY_BYTES, onError: (c) => c.json({ error: 'Requête trop volumineuse' }, 413) }))

  app.get('/api/health', (c) => c.json({ ok: true, timeZone }))

  app.post('/api/sync', async (c) => {
    const body = await readJson(c.req.raw)
    if (!body.ok) {
      return c.json({ error: 'Synchronisation refusée : corps JSON illisible' }, 400)
    }
    const parsed = syncRequestSchema.safeParse(body.value)
    if (!parsed.success) {
      return c.json({ error: `Synchronisation refusée : ${describeIssues(parsed.error)}` }, 400)
    }
    const request = parsed.data
    // Données effacées ou remplacées depuis un autre appareil : on renvoie l'instantané complet
    // et on ignore les changements de l'ancienne génération.
    if (request.generation !== store.generation()) {
      const response: SyncResponse = {
        generation: store.generation(),
        cursor: store.cursor(),
        reset: true,
        changes: store.changesSince(0),
        timeZone,
      }
      return c.json(response)
    }
    store.applyChanges(request.changes)
    const response: SyncResponse = {
      generation: store.generation(),
      cursor: store.cursor(),
      reset: false,
      changes: store.changesSince(request.cursor),
      timeZone,
    }
    return c.json(response)
  })

  app.post('/api/reset', async (c) => {
    const body = await readJson(c.req.raw)
    if (!body.ok) {
      return c.json({ error: 'Remplacement refusé : corps JSON illisible' }, 400)
    }
    const parsed = resetRequestSchema.safeParse(body.value)
    if (!parsed.success) {
      return c.json({ error: `Remplacement refusé : ${describeIssues(parsed.error)}` }, 400)
    }
    store.replaceAll(parsed.data.generation, parsed.data.records)
    const response: ResetResponse = { generation: store.generation(), cursor: store.cursor() }
    return c.json(response)
  })

  return app
}
