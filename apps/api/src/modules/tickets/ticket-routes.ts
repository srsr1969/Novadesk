import { Hono } from 'hono'
import type { Db } from '../../db/client'
import { AppError } from '../../lib/errors'
import { parseOrThrow } from '../../lib/validate'
import { createTicketInput, listTicketsQuery, ticketCodeParam } from './ticket-schema'
import { createTicket, getTicketByCode, listTickets } from './ticket-service'

export const ticketRoutes = (db: Db, now: () => Date) =>
  new Hono()
    .get('/', async (c) => {
      const filters = parseOrThrow(listTicketsQuery, c.req.query())
      const items = await listTickets(db, now(), filters)
      return c.json({ items, total: items.length })
    })
    .post('/', async (c) => {
      const payload = await c.req.json().catch(() => {
        throw new AppError(400, 'INVALID_JSON', 'อ่านข้อมูลไม่ได้ ตรวจว่าส่ง JSON ที่ถูกต้อง')
      })
      const input = parseOrThrow(createTicketInput, payload)
      const created = await createTicket(db, input, now())
      return c.json(await getTicketByCode(db, created.code, now()), 201)
    })
    .get('/:code', async (c) => {
      const { code } = parseOrThrow(ticketCodeParam, c.req.param())
      return c.json(await getTicketByCode(db, code, now()))
    })
