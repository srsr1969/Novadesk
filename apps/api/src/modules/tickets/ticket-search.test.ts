import { beforeEach, describe, expect, it } from 'vitest'
import { createApp } from '../../app'
import type { Db } from '../../db/client'
import { createTestDb, seedBasic, TEST_NOW } from '../../db/test-utils'
import { seedReference, seedTickets } from '../../db/seed'

type Item = { code: string; sla: { state: string; label: string; remainingMinutes: number } }

const base = {
  customerId: 'cus-vejthara',
  contractId: 'ma-2569-014',
  priority: 3,
  status: 'new' as const
}

describe('GET /api/tickets (AC-4 ค้นหา)', () => {
  let db: Db
  let app: ReturnType<typeof createApp>

  const list = async (query = '') => {
    const res = await app.request(`/api/tickets${query}`)
    const body = await res.json()
    return { res, body, codes: (body.items ?? []).map((t: Item) => t.code) as string[] }
  }

  beforeEach(async () => {
    db = createTestDb()
    await seedBasic(db)
    app = createApp({ db, now: () => TEST_NOW })
  })

  it('ไม่ส่งเงื่อนไข ได้เฉพาะที่ยังไม่ปิด เรียงตามเวลาที่เหลือน้อยไปมาก หยุดนับอยู่ท้าย', async () => {
    const { codes, body } = await list()

    expect(codes).toEqual(['ND-2038', 'ND-2040', 'ND-2042', 'ND-2044', 'ND-2027'])
    expect(body.total).toBe(5)
  })

  describe('ค้นด้วยข้อความ', () => {
    it('เลข Ticket', async () => expect((await list('?q=ND-2042')).codes).toEqual(['ND-2042']))
    it('เรื่อง', async () => expect((await list('?q=Firewall')).codes).toEqual(['ND-2027']))
    it('ชื่อลูกค้า', async () =>
      expect((await list(`?q=${encodeURIComponent('เวชธารา')}`)).codes).toEqual([
        'ND-2038',
        'ND-2042'
      ]))
    it('เลขสัญญา', async () => expect((await list('?q=MA-2569-021')).codes).toEqual(['ND-2040']))
    it('ไม่สนตัวพิมพ์เล็กใหญ่', async () => {
      expect((await list('?q=nd-2042')).codes).toEqual(['ND-2042'])
      expect((await list('?q=WI-FI')).codes).toEqual(['ND-2042'])
    })
    it('ตัดช่องว่างหัวท้าย', async () =>
      expect((await list('?q=%20%20ND-2042%20')).codes).toEqual(['ND-2042']))
    it('ไม่พบ ได้รายการว่างและ total 0', async () => {
      const { res, body } = await list('?q=ไม่มีแน่นอน')
      expect(res.status).toBe(200)
      expect(body).toEqual({ items: [], total: 0 })
    })
    it('ค้นเฉพาะในชุดที่ยังไม่ปิด', async () => expect((await list('?q=ND-2001')).codes).toEqual([]))

    it('% และ _ เป็นตัวอักษรธรรมดา', async () => {
      await seedTickets(
        db,
        [
          { ...base, code: 'ND-3001', title: 'งบเกิน 100% ของแผน', reportedAgo: 5 },
          { ...base, code: 'ND-3002', title: 'พอร์ต a_b ไม่ติด', reportedAgo: 5 },
          { ...base, code: 'ND-3003', title: 'พอร์ต axb ไม่ติด', reportedAgo: 5 }
        ],
        TEST_NOW
      )

      expect((await list('?q=%25')).codes).toEqual(['ND-3001'])
      expect((await list('?q=a_b')).codes).toEqual(['ND-3002'])
      expect((await list('?q=_')).codes).toEqual(['ND-3002'])
    })
  })

  describe('กรอง', () => {
    it('status=waiting_customer', async () =>
      expect((await list('?status=waiting_customer')).codes).toEqual(['ND-2027']))
    it('status=resolved เห็นใบที่ปิดแล้ว', async () =>
      expect((await list('?status=resolved')).codes).toEqual(['ND-2001']))
    it('tier', async () =>
      expect((await list('?tier=premium')).codes).toEqual(['ND-2038', 'ND-2042', 'ND-2044']))
    it('customerId', async () =>
      expect((await list('?customerId=cus-vejthara')).codes).toEqual(['ND-2038', 'ND-2042']))
    it('ใช้หลายตัวกรองพร้อมกัน', async () => {
      const q = '?tier=premium&customerId=cus-vejthara&status=acknowledged&q=wi-fi'
      expect((await list(q)).codes).toEqual(['ND-2042'])
      expect((await list('?tier=standard&customerId=cus-vejthara')).codes).toEqual([])
    })
    it('ค่าว่างถือว่าไม่ส่ง', async () => {
      const { res, codes } = await list('?q=&status=&tier=&customerId=')
      expect(res.status).toBe(200)
      expect(codes).toHaveLength(5)
    })
    it.each(['?status=foo', '?tier=gold'])('ตอบ 400 ข้อความไทย เมื่อ %s', async (q) => {
      const { res, body } = await list(q)
      expect(res.status).toBe(400)
      expect(body.error.code).toBe('VALIDATION_ERROR')
      expect(body.error.message).toMatch(/[฀-๿]/)
    })
  })

  describe('ลำดับ', () => {
    it('เกินเวลา (ค่าติดลบ) อยู่บนสุด', async () => {
      const { body } = await list()
      expect(body.items[0].sla.remainingMinutes).toBeLessThan(0)
    })

    it('เวลาเหลือเท่ากันเรียงเลขใหม่ก่อน เทียบเป็นตัวเลข', async () => {
      await seedTickets(
        db,
        [
          { ...base, code: 'ND-9', title: 'เก้า', reportedAgo: 5 },
          { ...base, code: 'ND-10', title: 'สิบ', reportedAgo: 5 }
        ],
        TEST_NOW
      )

      const { codes } = await list('?q=' + encodeURIComponent('สิบ'))
      expect(codes).toEqual(['ND-10'])
      const both = (await list()).codes.filter((c) => c === 'ND-9' || c === 'ND-10')
      expect(both).toEqual(['ND-10', 'ND-9'])
    })

    it('ใบที่ปิดแล้วเรียงเลขใหม่ไปเก่า', async () => {
      await seedTickets(
        db,
        [
          {
            ...base,
            code: 'ND-2009',
            title: 'x',
            status: 'resolved',
            reportedAgo: 600,
            ackAfter: 5,
            resolvedAfter: 60
          },
          {
            ...base,
            code: 'ND-2010',
            title: 'y',
            status: 'resolved',
            reportedAgo: 900,
            ackAfter: 5,
            resolvedAfter: 60
          }
        ],
        TEST_NOW
      )

      expect((await list('?status=resolved')).codes).toEqual(['ND-2010', 'ND-2009', 'ND-2001'])
    })
  })
})

describe('SLA ที่แสดงผ่าน API (AC-6)', () => {
  const premium = { customerId: 'cus-napalai-logis', contractId: 'ma-2569-003' }
  const standard = { customerId: 'cus-sriaksorn', contractId: 'ma-2569-021' }
  const basic = { customerId: 'cus-weerawat-law', contractId: 'ma-2569-027' }
  type Case = {
    name: string
    contract: typeof premium
    ago: number
    state: string
    label?: string
    extra?: Record<string, unknown>
  }

  // ขอบ 25%: เหลือ <= 25% ของเป้าหมายเป็น risk, เหลือ 0 เป็น breach
  const cases: Case[] = [
    {
      name: 'Premium ตอบรับ ปกติ',
      contract: premium,
      ago: 5,
      state: 'ok',
      label: 'ตอบรับ เหลือ 10 นาที'
    },
    { name: 'Premium ตอบรับ เหลือ 4 (>3.75) ปกติ', contract: premium, ago: 11, state: 'ok' },
    { name: 'Premium ตอบรับ เหลือ 3 (<=3.75) ใกล้เกิน', contract: premium, ago: 12, state: 'risk' },
    { name: 'Premium ตอบรับ เหลือ 0 เกิน', contract: premium, ago: 15, state: 'breach' },
    {
      name: 'Premium ตอบรับ เกิน 5 นาที',
      contract: premium,
      ago: 20,
      state: 'breach',
      label: 'ตอบรับ เกิน 5 นาที'
    },
    { name: 'Standard ตอบรับ เหลือ 8 (>7.5) ปกติ', contract: standard, ago: 22, state: 'ok' },
    { name: 'Standard ตอบรับ เหลือ 7 ใกล้เกิน', contract: standard, ago: 23, state: 'risk' },
    { name: 'Standard ตอบรับ เกิน', contract: standard, ago: 31, state: 'breach' },
    { name: 'Basic ตอบรับ เหลือ 31 (>30) ปกติ', contract: basic, ago: 89, state: 'ok' },
    { name: 'Basic ตอบรับ เหลือ 30 (=25% พอดี) ใกล้เกิน', contract: basic, ago: 90, state: 'risk' },
    { name: 'Basic ตอบรับ เกิน', contract: basic, ago: 121, state: 'breach' },
    {
      name: 'Basic ตอบรับ ปกติ',
      contract: basic,
      ago: 10,
      state: 'ok',
      label: 'ตอบรับ เหลือ 1 ชม. 50 นาที ทำการ'
    },
    {
      name: 'Premium ถึงหน้างาน เหลือ 30 (=25% พอดี) ใกล้เกิน',
      contract: premium,
      ago: 90,
      state: 'risk',
      label: 'ถึงหน้างาน เหลือ 30 นาที',
      extra: { status: 'acknowledged', requiresOnsite: true, ackAfter: 5 }
    },
    {
      name: 'Basic ถึงหน้างาน ปกติ',
      contract: basic,
      ago: 60,
      state: 'ok',
      label: 'ถึงหน้างาน เหลือ 8 ชม. ทำการ',
      extra: { status: 'acknowledged', requiresOnsite: true, ackAfter: 5 }
    },
    {
      name: 'P4 Standard แก้ไขเสร็จ (3 วัน) ปกติ',
      contract: standard,
      ago: 60,
      state: 'ok',
      label: 'แก้ไขเสร็จ เหลือ 2 วันทำการ 8 ชม.',
      extra: { priority: 4, status: 'in_progress', ackAfter: 5 }
    },
    {
      name: 'P4 Basic ขอบ 25% พอดี ใกล้เกิน',
      contract: basic,
      ago: 3240,
      state: 'risk',
      extra: { priority: 4, status: 'in_progress', ackAfter: 5 }
    },
    {
      name: 'P4 Premium เกิน',
      contract: premium,
      ago: 4400,
      state: 'breach',
      extra: { priority: 4, status: 'in_progress', ackAfter: 5 }
    },
    {
      name: 'รอลูกค้า หยุดนับ',
      contract: standard,
      ago: 100,
      state: 'paused',
      label: 'หยุดนับ',
      extra: { status: 'waiting_customer', pausedReason: 'รออนุมัติ Downtime', ackAfter: 5 }
    }
  ]

  it.each(cases)('$name', async ({ contract, ago, state, label, extra }) => {
    const db = createTestDb()
    await seedReference(db)
    await seedTickets(
      db,
      [{ ...base, ...contract, code: 'ND-5001', title: 'ทดสอบ SLA', reportedAgo: ago, ...extra }],
      TEST_NOW
    )
    const app = createApp({ db, now: () => TEST_NOW })

    const res = await app.request('/api/tickets')
    const [item] = (await res.json()).items as Item[]

    expect(item?.sla.state).toBe(state)
    if (label) expect(item?.sla.label).toBe(label)
  })
})
