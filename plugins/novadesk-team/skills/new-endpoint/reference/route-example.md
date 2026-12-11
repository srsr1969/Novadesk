# ตัวอย่าง: POST /api/tickets

คัดจากโมดูล `apps/api/src/modules/tickets/` ตัดส่วนที่ไม่เกี่ยวออกให้สั้น
ใช้เป็นต้นแบบของโมดูลใหม่ ห้ามลอกรูปแบบจาก `apps/api/src/legacy/` (ไฟล์จริงของ Ticket ยังเรียก legacy อยู่บางส่วน ตัวอย่างนี้ไม่รวมส่วนนั้น)

## 1. Schema (`ticket-schema.ts`)
Zod เป็นแหล่งเดียวของทั้งการตรวจ Input และ Type ข้อความ Error เป็นภาษาไทยทุกช่อง

```ts
import { z } from 'zod'
import { TICKET_CHANNELS } from '../../db/schema'

export const createTicketInput = z.object({
  customerId: z.string({ error: 'ต้องเลือกลูกค้า' }).min(1, 'ต้องเลือกลูกค้า'),
  contractId: z.string({ error: 'ต้องเลือกสัญญา' }).min(1, 'ต้องเลือกสัญญา'),
  title: z
    .string({ error: 'ต้องระบุเรื่อง' })
    .trim()
    .min(1, 'ต้องระบุเรื่อง')
    .max(200, 'เรื่องยาวเกิน 200 ตัวอักษร'),
  priority: z
    .number({ error: 'ต้องเลือกระดับความสำคัญ (1 ถึง 4)' })
    .int('ระดับความสำคัญต้องเป็นจำนวนเต็ม 1 ถึง 4')
    .min(1, 'ระดับความสำคัญต้องเป็น 1 ถึง 4')
    .max(4, 'ระดับความสำคัญต้องเป็น 1 ถึง 4'),
  channel: z.enum(TICKET_CHANNELS, { error: 'ต้องเลือกช่องทางแจ้ง' }),
  requiresOnsite: z.boolean({ error: 'ต้องไปหน้างานต้องเป็น true หรือ false' }).default(false)
})

export type CreateTicketInput = z.infer<typeof createTicketInput>
```

## 2. Route (`ticket-routes.ts`)
Route บาง: อ่าน JSON, ตรวจด้วย `parseOrThrow`, เรียก Service, ตอบ 201
`db` และ `now` ถูกส่งเข้ามา เทสต์จึงใช้ SQLite in-memory และเวลาคงที่ได้

```ts
import { Hono } from 'hono'
import type { Db } from '../../db/client'
import { AppError } from '../../lib/errors'
import { parseOrThrow } from '../../lib/validate'
import { createTicketInput } from './ticket-schema'
import { createTicket, getTicketByCode } from './ticket-service'

export const ticketRoutes = (db: Db, now: () => Date) =>
  new Hono().post('/', async (c) => {
    const payload = await c.req.json().catch(() => {
      throw new AppError(400, 'INVALID_JSON', 'อ่านข้อมูลไม่ได้ ตรวจว่าส่ง JSON ที่ถูกต้อง')
    })
    const input = parseOrThrow(createTicketInput, payload)
    const created = await createTicket(db, input, now())
    return c.json(await getTicketByCode(db, created.code, now()), 201)
  })
```

## 3. Service (`ticket-service.ts`)
กฎธุรกิจอยู่ที่นี่ ตรวจครบก่อนออกเลข Ticket เพื่อไม่ให้เลขเว้นช่วง
ละเมิดกฎโยน `unprocessable(CODE, ข้อความไทย)` ซึ่งตอบ 422 เป็น `{ error: { code, message } }`

```ts
import { eq } from 'drizzle-orm'
import type { Db } from '../../db/client'
import { contracts, ticketEvents, tickets } from '../../db/schema'
import { unprocessable } from '../../lib/errors'
import { bangkokDate } from '../../lib/thai-date'
import { isContractActive } from '../contracts/contract-service'
import { nextTicketCode } from './ticket-code'
import type { CreateTicketInput } from './ticket-schema'

export const createTicket = async (db: Db, input: CreateTicketInput, now: Date) => {
  const [contract] = await db.select().from(contracts).where(eq(contracts.id, input.contractId))
  if (!contract) {
    throw unprocessable(
      'CONTRACT_NOT_FOUND',
      `บันทึกไม่ได้ ไม่พบสัญญารหัส ${input.contractId} เลือกสัญญาจากรายการอีกครั้ง`
    )
  }
  if (!isContractActive(contract, bangkokDate(now))) {
    throw unprocessable(
      'CONTRACT_NOT_ACTIVE',
      `บันทึกไม่ได้ สัญญา ${contract.number} ไม่อยู่ในช่วงใช้งาน เลือกสัญญาที่ยังใช้งานอยู่ หรือแจ้งผู้ดูแลลูกค้า`
    )
  }

  const reportedAt = now.toISOString() // เก็บเป็น ISO 8601 UTC
  const [ticket] = await db
    .insert(tickets)
    .values({ ...input, code: await nextTicketCode(db), status: 'new', reportedAt })
    .returning()
  if (!ticket) throw new Error('บันทึก Ticket ไม่สำเร็จ')

  await db.insert(ticketEvents).values({
    ticketId: ticket.id,
    kind: 'system',
    author: 'ระบบ',
    body: `รับแจ้งเหตุ ${ticket.code}`,
    createdAt: reportedAt
  })
  return { ...ticket, contract }
}
```

หมายเหตุ: ของจริงตรวจลูกค้า หน้างาน และเลขชนกันเพิ่ม ดู `ticket-service.ts`

## 4. เทสต์ (`ticket-intake.test.ts`)
ใช้ `app.request()` กับฐานข้อมูล in-memory เขียนก่อนโค้ดและต้องเห็นล้มเหลวก่อน
ครอบคลุมอย่างน้อย: สำเร็จ, 400, 422 (ตรวจข้อความ Error เต็ม และตรวจว่าไม่มีข้อมูลเพิ่มในฐานข้อมูล)

```ts
import { beforeEach, describe, expect, it } from 'vitest'
import { createApp } from '../../app'
import type { Db } from '../../db/client'
import { tickets } from '../../db/schema'
import { createTestDb, seedBasic, TEST_NOW } from '../../db/test-utils'

const validBody = {
  customerId: 'cus-vejthara',
  contractId: 'ma-2569-014',
  title: 'เครื่องพิมพ์ห้องจ่ายยาไม่พิมพ์',
  priority: 3,
  channel: 'phone',
  requiresOnsite: false
}

describe('POST /api/tickets', () => {
  let db: Db
  let app: ReturnType<typeof createApp>
  const post = (body: unknown) =>
    app.request('/api/tickets', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body)
    })

  beforeEach(async () => {
    db = createTestDb()
    await seedBasic(db)
    app = createApp({ db, now: () => TEST_NOW })
  })

  it('สร้างสำเร็จ ตอบ 201 สถานะ new และมีเหตุการณ์ระบบ', async () => {
    const res = await post(validBody)

    expect(res.status).toBe(201)
    const body = await res.json()
    expect(body.status).toBe('new')
    expect(body.events.map((e: { body: string }) => e.body)).toEqual([`รับแจ้งเหตุ ${body.code}`])
  })

  it('ตอบ 400 VALIDATION_ERROR เมื่อไม่ระบุเรื่อง', async () => {
    const res = await post({ ...validBody, title: '' })

    expect(res.status).toBe(400)
    expect((await res.json()).error.code).toBe('VALIDATION_ERROR')
  })

  it('ตอบ 422 เมื่อไม่พบสัญญา และไม่สร้าง Ticket เพิ่ม', async () => {
    const before = (await db.select().from(tickets)).length

    const res = await post({ ...validBody, contractId: 'ma-9999' })

    expect(res.status).toBe(422)
    expect((await res.json()).error.code).toBe('CONTRACT_NOT_FOUND')
    expect((await db.select().from(tickets)).length).toBe(before)
  })
})
```
