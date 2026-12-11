import { beforeEach, describe, expect, it } from 'vitest'
import { createApp } from '../../app'
import { tickets } from '../../db/schema'
import { seedReference } from '../../db/seed'
import { createTestDb, seedBasic, TEST_NOW } from '../../db/test-utils'

// ข้อมูลทดสอบที่ TEST_NOW (พฤหัสบดี 3 ธ.ค. 2569 14:00 เวลาไทย):
// ND-2038 Premium เกินขั้นถึงหน้างาน 10 นาที (ช่าง วิชัย)  ND-2040 Standard ตอบรับ เหลือ 6 นาที (ยังไม่มีช่าง)
// ND-2042 Premium ถึงหน้างาน เหลือ 25 นาที (ยังไม่มีช่าง)  ND-2027 Standard หยุดนับ  ND-2044 P4 ปกติ  ND-2001 ปิดแล้วทันเวลา
describe('GET /api/sla/summary', () => {
  let app: ReturnType<typeof createApp>

  beforeEach(async () => {
    const db = createTestDb()
    await seedBasic(db)
    app = createApp({ db, now: () => TEST_NOW })
  })

  const getSummary = async (query = '') => {
    const res = await app.request(`/api/sla/summary${query}`)
    return { res, body: await res.json() }
  }

  it('สรุป 4 ช่อง: เกินตอนนี้ จะเกินใน 1 ชม. หยุดนับ และอัตราทำได้ตาม SLA 30 วัน', async () => {
    const { res, body } = await getSummary()

    expect(res.status).toBe(200)
    expect(body.breachNow).toEqual({ count: 1, maxOverdueMinutes: 10 })
    expect(body.riskWithinHour).toEqual({ count: 2, unassigned: 2 })
    expect(body.paused).toEqual({ count: 1 })
    // 6 ใบใน 30 วัน ทำได้ 5 (ND-2038 เกินขั้นถึงหน้างาน)
    expect(body.compliance).toEqual({ percent: 83, target: 95, total: 6, met: 5 })
  })

  it('ต้องจัดการก่อน: เฉพาะเกินและใกล้เกิน เรียงเวลาที่เหลือน้อยไปมาก', async () => {
    const { body } = await getSummary()

    expect(body.attention.map((t: { code: string }) => t.code)).toEqual([
      'ND-2038',
      'ND-2040',
      'ND-2042'
    ])
    expect(body.attention[0].sla.label).toBe('ถึงหน้างาน เกิน 10 นาที')
    expect(body.attention[1].sla.label).toBe('ตอบรับ เหลือ 6 นาที')
  })

  it('เกิน SLA แยกตามลูกค้า 30 วัน เรียงมากไปน้อย', async () => {
    const { body } = await getSummary()

    expect(body.breachByCustomer).toEqual([
      { customerId: 'cus-vejthara', customerName: 'รพ.เวชธารา', count: 1 }
    ])
  })

  it('ตาราง SLA ตามระดับสัญญาตรงกับ design.md ข้อ 5', async () => {
    const { body } = await getSummary()

    expect(body.tiers).toEqual([
      {
        tier: 'premium',
        tierLabel: 'Premium',
        hours: '24 ชม. ทุกวัน',
        ack: '15 นาที',
        onsite: '2 ชม.',
        resolve: '6 ชม.'
      },
      {
        tier: 'standard',
        tierLabel: 'Standard',
        hours: 'จ.-ศ. 08:30-17:30',
        ack: '30 นาที',
        onsite: '4 ชม. ทำการ',
        resolve: '1 วันทำการ'
      },
      {
        tier: 'basic',
        tierLabel: 'Basic',
        hours: 'จ.-ศ. 08:30-17:30',
        ack: '2 ชม. ทำการ',
        onsite: '1 วันทำการ',
        resolve: '3 วันทำการ'
      }
    ])
  })

  it('คืนกฎแจ้งเตือน 4 กฎตามลำดับ พร้อมสถานะเปิดปิด', async () => {
    const { body } = await getSummary()

    expect(body.alertRules).toHaveLength(4)
    expect(body.alertRules[0]).toMatchObject({ id: 'near-breach-25', enabled: true })
    expect(body.alertRules[3]).toMatchObject({ id: 'premium-p1-unassigned-10', enabled: false })
  })

  it('กรองตามระดับสัญญา standard เหลือ ND-2040 และ ND-2027', async () => {
    const { body } = await getSummary('?tier=standard')

    expect(body.breachNow.count).toBe(0)
    expect(body.riskWithinHour).toEqual({ count: 1, unassigned: 1 })
    expect(body.paused.count).toBe(1)
    expect(body.attention.map((t: { code: string }) => t.code)).toEqual(['ND-2040'])
  })

  it('ระดับสัญญาไม่ถูกต้องตอบ 400 พร้อมข้อความไทย', async () => {
    const { res, body } = await getSummary('?tier=gold')

    expect(res.status).toBe(400)
    expect(body.error.code).toBe('VALIDATION_ERROR')
    expect(body.error.message).toContain('ข้อมูลไม่ถูกต้อง')
  })
})

describe('PATCH /api/sla/alert-rules/:id', () => {
  let app: ReturnType<typeof createApp>

  beforeEach(async () => {
    const db = createTestDb()
    await seedBasic(db)
    app = createApp({ db, now: () => TEST_NOW })
  })

  const patch = (id: string, body: unknown) =>
    app.request(`/api/sla/alert-rules/${id}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body)
    })

  it('ปิดกฎแล้วเปิดดูใหม่ในสรุปเห็นค่าที่บันทึก', async () => {
    const res = await patch('breach', { enabled: false })

    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({ id: 'breach', enabled: false })

    const summary = await (await app.request('/api/sla/summary')).json()
    expect(summary.alertRules.find((r: { id: string }) => r.id === 'breach').enabled).toBe(false)
  })

  it('เปิดกฎที่ปิดอยู่ได้', async () => {
    const res = await patch('premium-p1-unassigned-10', { enabled: true })

    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({ enabled: true })
  })

  it('ไม่พบกฎตอบ 404 พร้อมข้อความไทย', async () => {
    const res = await patch('unknown-rule', { enabled: true })

    expect(res.status).toBe(404)
    expect((await res.json()).error.message).toContain('ไม่พบกฎแจ้งเตือน')
  })

  it('enabled ไม่ใช่ boolean ตอบ 400', async () => {
    const res = await patch('breach', { enabled: 'yes' })

    expect(res.status).toBe(400)
    expect((await res.json()).error.code).toBe('VALIDATION_ERROR')
  })

  it('ไม่ส่ง enabled ตอบ 400', async () => {
    const res = await patch('breach', {})

    expect(res.status).toBe(400)
  })
})

describe('GET /api/sla/summary: ช่อง "จะเกินภายใน 1 ชม." ของสัญญานับเวลาทำการ', () => {
  it('นับ Ticket Standard ที่เหลือ 15 นาทีทำการ แม้นอกเวลาทำการเส้นกำหนดอยู่ถัดไปหลายชั่วโมง', async () => {
    const db = createTestDb()
    await seedReference(db)
    // แจ้ง พฤ. 17:15 ตอบรับ 30 นาทีทำการ ตอนนี้ พฤ. 18:30 ใช้ไป 15 เหลือ 15 เส้นกำหนด ศ. 08:45
    await db.insert(tickets).values({
      code: 'ND-3001',
      customerId: 'cus-sriaksorn',
      contractId: 'ma-2569-021',
      title: 'ตอบรับค้างนอกเวลาทำการ',
      priority: 3,
      status: 'new',
      reportedAt: new Date('2026-12-03T17:15:00+07:00').toISOString()
    })
    const app = createApp({ db, now: () => new Date('2026-12-03T18:30:00+07:00') })

    const body = await (await app.request('/api/sla/summary')).json()

    expect(body.riskWithinHour).toEqual({ count: 1, unassigned: 1 })
  })
})
