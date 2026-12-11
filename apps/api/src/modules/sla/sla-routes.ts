import { Hono } from 'hono'
import type { Db } from '../../db/client'
import { parseOrThrow } from '../../lib/validate'
import { alertRuleIdParam, summaryQuery, updateAlertRuleInput } from './sla-schema'
import { getSlaSummary, setAlertRuleEnabled } from './sla-service'

export const slaRoutes = (db: Db, now: () => Date) =>
  new Hono()
    .get('/summary', async (c) => {
      const query = parseOrThrow(summaryQuery, c.req.query())
      return c.json(await getSlaSummary(db, now(), query))
    })
    .patch('/alert-rules/:id', async (c) => {
      const { id } = parseOrThrow(alertRuleIdParam, c.req.param())
      const body = parseOrThrow(updateAlertRuleInput, await c.req.json().catch(() => ({})))
      return c.json(await setAlertRuleEnabled(db, id, body.enabled))
    })
