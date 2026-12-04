import { beforeEach, describe, expect, it } from 'vitest'
import { createApp } from '../../app'
import type { Db } from '../../db/client'
import { contracts, tickets } from '../../db/schema'
import { seedReference } from '../../db/seed'
import { createTestDb, seedBasic, TEST_NOW } from '../../db/test-utils'
import { nextTicketCode } from './ticket-code'
import { createTicket } from './ticket-service'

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

  const post = (body: unknown, target = app) =>
    target.request('/api/tickets', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: typeof body === 'string' ? body : JSON.stringify(body)
    })
  const ticketCount = async () => (await db.select().from(tickets)).length

  beforeEach(async () => {
    db = createTestDb()
    await seedBasic(db)
    app = createApp({ db, now: () => TEST_NOW })
  })

  describe('AC-1 รับแจ้งเหตุ', () => {
    it('สร้างสำเร็จ ตอบ 201 พร้อมเลขต่อจากล่าสุด สถานะ new เวลารับแจ้ง ช่องทาง และเหตุการณ์ระบบ', async () => {
      const res = await post(validBody)

      expect(res.status).toBe(201)
      const body = await res.json()
      expect(body.code).toBe('ND-2045')
      expect(body.status).toBe('new')
      expect(body.reportedAt).toBe(TEST_NOW.toISOString())
      expect(body.channel).toBe('phone')
      expect(body.events.map((e: { body: string }) => e.body)).toEqual(['รับแจ้งเหตุ ND-2045'])
    })

    it.each(['phone', 'email', 'line', 'portal'])('รับช่องทาง %s', async (channel) => {
      const res = await post({ ...validBody, channel })

      expect(res.status).toBe(201)
      expect((await res.json()).channel).toBe(channel)
    })

    it.each([1, 4])('รับ priority P%s', async (priority) => {
      const res = await post({ ...validBody, priority })

      expect(res.status).toBe(201)
      expect((await res.json()).priority).toBe(priority)
    })

    it('รับเรื่องยาว 200 ตัวอักษร', async () => {
      expect((await post({ ...validBody, title: 'ก'.repeat(200) })).status).toBe(201)
    })

    const invalidCases: [string, unknown][] = [
      ['ไม่ส่ง customerId', { ...validBody, customerId: undefined }],
      ['ไม่ส่ง contractId', { ...validBody, contractId: undefined }],
      ['ไม่ส่งเรื่อง', { ...validBody, title: undefined }],
      ['ไม่ส่ง priority', { ...validBody, priority: undefined }],
      ['ไม่ส่ง channel', { ...validBody, channel: undefined }],
      ['customerId ผิดชนิด', { ...validBody, customerId: 123 }],
      ['title ผิดชนิด', { ...validBody, title: ['x'] }],
      ['priority เป็นข้อความ', { ...validBody, priority: '2' }],
      ['requiresOnsite ผิดชนิด', { ...validBody, requiresOnsite: 'yes' }],
      ['priority 0', { ...validBody, priority: 0 }],
      ['priority 5', { ...validBody, priority: 5 }],
      ['priority 1.5', { ...validBody, priority: 1.5 }],
      ['channel นอกรายการ', { ...validBody, channel: 'fax' }],
      ['เรื่องว่าง', { ...validBody, title: '   ' }],
      ['เรื่อง 201 ตัวอักษร', { ...validBody, title: 'ก'.repeat(201) }]
    ]
    it.each(invalidCases)('ตอบ 400 ข้อความไทย เมื่อ%s', async (_name, payload) => {
      const res = await post(payload)

      expect(res.status).toBe(400)
      const body = await res.json()
      expect(body.error.code).toBe('VALIDATION_ERROR')
      expect(body.error.message).toMatch(/[฀-๿]/)
      // ไม่มีข้อความภาษาอังกฤษของ Zod หลุดมาให้ผู้ใช้เห็น
      expect(body.error.message).not.toMatch(/Invalid|expected|received|Too (big|small)/i)
      expect(await ticketCount()).toBe(6)
    })

    it('ตอบ 400 INVALID_JSON เมื่อ JSON เสีย', async () => {
      const res = await post('{ไม่ใช่ json')

      expect(res.status).toBe(400)
      const body = await res.json()
      expect(body.error.code).toBe('INVALID_JSON')
      expect(body.error.message).toMatch(/[฀-๿]/)
    })
  })

  describe('AC-2 ตรวจสัญญา', () => {
    it('สัญญาที่ยังใช้งานของลูกค้า สร้างได้', async () => {
      expect((await post(validBody)).status).toBe(201)
    })

    it('สัญญาหมดอายุ ตอบ 422 ข้อความตามออกแบบและไม่มี Ticket เพิ่ม', async () => {
      const res = await post({
        ...validBody,
        customerId: 'cus-pruksa-foods',
        contractId: 'ma-2568-031'
      })

      expect(res.status).toBe(422)
      const body = await res.json()
      expect(body.error.message).toBe(
        'บันทึกไม่ได้ สัญญา MA-2568-031 สิ้นสุดแล้วเมื่อ 30 ก.ย. 2569 เลือกสัญญาที่ยังใช้งานอยู่ หรือแจ้งผู้ดูแลลูกค้า'
      )
      expect(await ticketCount()).toBe(6)
    })

    it('สัญญาเป็นของลูกค้าอื่น ตอบ 422', async () => {
      const res = await post({ ...validBody, contractId: 'ma-2569-003' })

      expect(res.status).toBe(422)
      expect(await ticketCount()).toBe(6)
    })

    it('ไม่พบสัญญา ตอบ 422', async () => {
      expect((await post({ ...validBody, contractId: 'ma-9999' })).status).toBe(422)
      expect(await ticketCount()).toBe(6)
    })

    it('ไม่พบลูกค้า ตอบ 422', async () => {
      expect((await post({ ...validBody, customerId: 'cus-none' })).status).toBe(422)
      expect(await ticketCount()).toBe(6)
    })

    it('สัญญายังไม่ถึงวันเริ่ม ตอบ 422 และบอกวันเริ่ม', async () => {
      await db.insert(contracts).values({
        id: 'ma-2570-001',
        number: 'MA-2570-001',
        customerId: 'cus-vejthara',
        tier: 'premium',
        startDate: '2027-01-01',
        endDate: '2027-12-31'
      })

      const res = await post({ ...validBody, contractId: 'ma-2570-001' })

      expect(res.status).toBe(422)
      expect((await res.json()).error.message).toContain('1 ม.ค. 2570')
      expect(await ticketCount()).toBe(6)
    })

    it('siteId ที่ไม่ใช่ของลูกค้า ตอบ 422', async () => {
      const res = await post({ ...validBody, siteId: 'site-napalai-bangna' })

      expect(res.status).toBe(422)
      expect(await ticketCount()).toBe(6)
    })

    it('siteId ของลูกค้า สร้างได้', async () => {
      const res = await post({ ...validBody, siteId: 'site-vejthara-opd' })

      expect(res.status).toBe(201)
      expect((await res.json()).site.id).toBe('site-vejthara-opd')
    })
  })

  describe('AC-3 ขอบวันที่ตามเวลาไทย', () => {
    const appAt = (iso: string) => createApp({ db, now: () => new Date(iso) })
    const body = { ...validBody, customerId: 'cus-napalai-logis', contractId: 'ma-2569-003' }

    it('31 ธ.ค. 23:59 ไทย (วันสิ้นสุด) ยังสร้างได้', async () => {
      expect((await post(body, appAt('2026-12-31T16:59:00.000Z'))).status).toBe(201)
    })

    it('1 ม.ค. 00:00 ไทย ได้ 422', async () => {
      expect((await post(body, appAt('2026-12-31T17:00:00.000Z'))).status).toBe(422)
    })

    it('วันเริ่ม 00:00 ไทย สร้างได้', async () => {
      expect((await post(body, appAt('2025-12-31T17:00:00.000Z'))).status).toBe(201)
    })

    it('ก่อนวันเริ่ม 1 นาที ได้ 422', async () => {
      expect((await post(body, appAt('2025-12-31T16:59:00.000Z'))).status).toBe(422)
    })
  })
})

describe('nextTicketCode และ createTicket', () => {
  const insertCodes = async (db: Db, numbers: number[]) => {
    await db.insert(tickets).values(
      numbers.map((n) => ({
        code: `ND-${n}`,
        customerId: 'cus-vejthara',
        contractId: 'ma-2569-014',
        title: `t${n}`,
        priority: 3,
        reportedAt: TEST_NOW.toISOString()
      }))
    )
  }
  const seeded = async () => {
    const db = createTestDb()
    await seedReference(db)
    return db
  }

  it('ฐานว่างได้ ND-1', async () => {
    expect(await nextTicketCode(createTestDb())).toBe('ND-1')
  })

  it('ND-9 กับ ND-10 ได้ ND-11', async () => {
    const db = await seeded()
    await insertCodes(db, [9, 10])
    expect(await nextTicketCode(db)).toBe('ND-11')
  })

  it('ND-9999 กับ ND-10000 ได้ ND-10001', async () => {
    const db = await seeded()
    await insertCodes(db, [9999, 10000])
    expect(await nextTicketCode(db)).toBe('ND-10001')
  })

  it('ND-1 ถึง ND-1000 ได้ ND-1001 (docs/issues/001)', async () => {
    const db = await seeded()
    await insertCodes(
      db,
      Array.from({ length: 1000 }, (_, i) => i + 1)
    )
    expect(await nextTicketCode(db)).toBe('ND-1001')
  })

  it('สร้างพร้อมกัน 2 คำขอได้คนละเลข', async () => {
    const db = createTestDb()
    await seedBasic(db)
    const input = { ...validBody, channel: 'phone' as const, requiresOnsite: false }

    const [a, b] = await Promise.all([
      createTicket(db, input, TEST_NOW),
      createTicket(db, input, TEST_NOW)
    ])

    expect(a.code).not.toBe(b.code)
    expect([a.code, b.code].sort()).toEqual(['ND-2045', 'ND-2046'])
  })
})
