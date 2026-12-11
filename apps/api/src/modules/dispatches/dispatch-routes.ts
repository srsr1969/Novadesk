import { Hono } from 'hono'
import type { Db } from '../../db/client'
import { AppError } from '../../lib/errors'
import { parseOrThrow } from '../../lib/validate'
import { ticketCodeParam } from '../tickets/ticket-schema'
import { createDispatchInput, dispatchIdParam, updateDispatchInput } from './dispatch-schema'
import {
  createDispatch,
  listDispatches,
  suggestEngineers,
  updateDispatchStatus
} from './dispatch-service'

const readJson = (request: Request) =>
  request.json().catch(() => {
    throw new AppError(400, 'INVALID_JSON', 'อ่านข้อมูลไม่ได้ ตรวจว่าส่ง JSON ที่ถูกต้อง')
  })

/** Mount ที่ /api ได้ Path /tickets/:code/engineer-suggestions, /tickets/:code/dispatches และ /dispatches/:id */
export const dispatchRoutes = (db: Db, now: () => Date) =>
  new Hono()
    .get('/tickets/:code/engineer-suggestions', async (c) => {
      const { code } = parseOrThrow(ticketCodeParam, c.req.param())
      return c.json(await suggestEngineers(db, code, now()))
    })
    .post('/tickets/:code/dispatches', async (c) => {
      const { code } = parseOrThrow(ticketCodeParam, c.req.param())
      const input = parseOrThrow(createDispatchInput, await readJson(c.req.raw))
      return c.json(await createDispatch(db, code, input.engineerId, now()), 201)
    })
    .get('/dispatches', async (c) => {
      const items = await listDispatches(db)
      return c.json({ items, total: items.length })
    })
    .patch('/dispatches/:id', async (c) => {
      const { id } = parseOrThrow(dispatchIdParam, c.req.param())
      const input = parseOrThrow(updateDispatchInput, await readJson(c.req.raw))
      return c.json(await updateDispatchStatus(db, id, input.status, now()))
    })
