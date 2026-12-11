import { asc, eq } from 'drizzle-orm'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp } from '../../app'
import type { Db } from '../../db/client'
import {
  contracts,
  customers,
  dispatches,
  engineers,
  sites,
  ticketEvents,
  tickets,
  type DISPATCH_STATUSES
} from '../../db/schema'
import { CONTRACTS, CUSTOMERS, SITES } from '../../db/seed'
import { createTestDb, TEST_NOW } from '../../db/test-utils'

type DispatchStatus = (typeof DISPATCH_STATUSES)[number]

type Suggestion = {
  engineerId: string
  name: string
  initials: string
  team: string
  status: string
  etaMinutes: number
  distanceKm: number
  sameCustomer: boolean
  fitsSla: boolean
  lateByMinutes: number
  currentSite: { id: string; name: string } | null
}

type SuggestionsBody = {
  ticket: { code: string; siteId: string | null; requiresOnsite: boolean }
  remainingMinutes: number
  items: Suggestion[]
}

type ErrorBody = { error: { code: string; message: string } }

const THAI = /[฀-๿]/

const minutesBefore = (minutes: number) =>
  new Date(TEST_NOW.getTime() - minutes * 60_000).toISOString()

// ช่างตามสเปก: ตำแหน่งล่าสุดและหน้างานตรงกับ docs/specs/dispatch.md
const OFFICE = { lat: 13.7466, lng: 100.5393 }
const WICHAI = {
  id: 'eng-wichai',
  name: 'วิชัย สายทอง',
  initials: 'วส',
  team: 'network',
  status: 'en_route',
  lat: 13.7563,
  lng: 100.5418,
  currentSiteId: 'site-vejthara-opd'
} as const
const SUKANYA = {
  id: 'eng-sukanya',
  name: 'สุกัญญา กล้าหาญ',
  initials: 'สก',
  team: 'network',
  status: 'available',
  lat: 13.721,
  lng: 100.529,
  currentSiteId: null
} as const
const OFF_ENGINEER = {
  id: 'eng-kittipong',
  name: 'กิตติพงษ์ มั่นคง',
  initials: 'กม',
  team: 'server',
  status: 'off',
  ...OFFICE,
  currentSiteId: null
} as const

type EngineerInput = Partial<typeof engineers.$inferInsert> & { id: string }

const engineerRow = (input: EngineerInput): typeof engineers.$inferInsert => ({
  name: input.id,
  initials: 'ชช',
  team: 'network',
  status: 'available',
  ...OFFICE,
  currentSiteId: null,
  ...input
})

describe('Dispatch API', () => {
  let db: Db
  let app: ReturnType<typeof createApp>
  let clock: Date

  const addEngineers = async (...list: EngineerInput[]) => {
    await db.insert(engineers).values(list.map(engineerRow))
  }

  /** Ticket เริ่มต้น: เวชธารา (Premium) หน้างานอาคารอำนวยการ ต้องไปหน้างาน ตอบรับแล้ว เหลือเวลาขั้นถึงหน้างาน = 120 - reportedMinutesAgo */
  const addTicket = async (
    options: {
      code?: string
      reportedMinutesAgo?: number
      requiresOnsite?: boolean
      siteId?: string | null
      acknowledged?: boolean
      onsiteAt?: string | null
    } = {}
  ) => {
    const reportedMinutesAgo = options.reportedMinutesAgo ?? 60
    const reportedAt = minutesBefore(reportedMinutesAgo)
    const [row] = await db
      .insert(tickets)
      .values({
        code: options.code ?? 'ND-3001',
        customerId: 'cus-vejthara',
        contractId: 'ma-2569-014',
        siteId: options.siteId === undefined ? 'site-vejthara-admin' : options.siteId,
        title: 'ทดสอบการส่งช่าง',
        priority: 2,
        status: 'acknowledged',
        requiresOnsite: options.requiresOnsite ?? true,
        reportedAt,
        acknowledgedAt:
          options.acknowledged === false ? null : minutesBefore(reportedMinutesAgo - 5),
        onsiteAt: options.onsiteAt ?? null
      })
      .returning()
    return row!
  }

  const addDispatch = async (
    ticketId: number,
    options: { engineerId?: string; status?: DispatchStatus; etaMinutes?: number } = {}
  ) => {
    const status = options.status ?? 'assigned'
    const [row] = await db
      .insert(dispatches)
      .values({
        ticketId,
        engineerId: options.engineerId ?? 'eng-wichai',
        status,
        etaMinutes: options.etaMinutes ?? 41,
        assignedAt: minutesBefore(30),
        enRouteAt: status === 'assigned' ? null : minutesBefore(20),
        onsiteAt: status === 'onsite' || status === 'done' ? minutesBefore(10) : null,
        doneAt: status === 'done' ? minutesBefore(5) : null
      })
      .returning()
    return row!
  }

  const suggest = (code: string) => app.request(`/api/tickets/${code}/engineer-suggestions`)
  const suggestions = async (code = 'ND-3001') => {
    const res = await suggest(code)
    expect(res.status).toBe(200)
    return (await res.json()) as SuggestionsBody
  }
  const byId = (body: SuggestionsBody, engineerId: string) => {
    const item = body.items.find((i) => i.engineerId === engineerId)
    expect(item, `ต้องมีช่าง ${engineerId} ในรายการแนะนำ`).toBeDefined()
    return item!
  }

  const postDispatch = (code: string, body: unknown) =>
    app.request(`/api/tickets/${code}/dispatches`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: typeof body === 'string' ? body : JSON.stringify(body)
    })
  const patchDispatch = (id: string | number, body: unknown) =>
    app.request(`/api/dispatches/${id}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: typeof body === 'string' ? body : JSON.stringify(body)
    })

  const eventsOf = (ticketId: number) =>
    db
      .select()
      .from(ticketEvents)
      .where(eq(ticketEvents.ticketId, ticketId))
      .orderBy(asc(ticketEvents.id))
  const allDispatches = () => db.select().from(dispatches).orderBy(asc(dispatches.id))
  const ticketById = async (id: number) =>
    (await db.select().from(tickets).where(eq(tickets.id, id)))[0]!

  const expectError = async (res: Response, status: number, code: string) => {
    expect(res.status).toBe(status)
    const body = (await res.json()) as ErrorBody
    expect(body.error.code).toBe(code)
    expect(body.error.message).toMatch(THAI)
    return body.error.message
  }

  beforeEach(async () => {
    // เวลาตายตัวทั้งนาฬิกาของระบบและ now ที่ฉีดให้แอป
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(TEST_NOW)
    clock = TEST_NOW
    db = createTestDb()
    await db.insert(customers).values(CUSTOMERS)
    await db.insert(contracts).values(CONTRACTS)
    await db.insert(sites).values(SITES)
    app = createApp({ db, now: () => clock })
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  describe('GET /api/tickets/:code/engineer-suggestions', () => {
    describe('AC-1 แนะนำช่างเรียงตาม ETA', () => {
      it('ไม่มีช่างสถานะ off ในผลลัพธ์', async () => {
        await addEngineers(SUKANYA, OFF_ENGINEER, { id: 'eng-narong', status: 'off' })
        await addTicket()

        const body = await suggestions()

        expect(body.items.map((i) => i.engineerId)).toEqual(['eng-sukanya'])
      })

      it('เรียง ETA น้อยไปมาก เมื่อไม่มีช่างลูกค้ารายเดียวกัน', async () => {
        await addEngineers({ id: 'eng-busy', status: 'busy' }, SUKANYA, {
          id: 'eng-office',
          status: 'available'
        })
        await addTicket()

        const body = await suggestions()

        expect(body.items.map((i) => [i.engineerId, i.etaMinutes])).toEqual([
          ['eng-office', 15],
          ['eng-sukanya', 20],
          ['eng-busy', 45]
        ])
      })

      it('ETA เท่ากันเรียงตาม engineerId เพื่อให้ผลคงที่', async () => {
        await addEngineers({ id: 'eng-b' }, { id: 'eng-c' }, { id: 'eng-a' })
        await addTicket()

        const body = await suggestions()

        expect(body.items.map((i) => i.engineerId)).toEqual(['eng-a', 'eng-b', 'eng-c'])
        expect(new Set(body.items.map((i) => i.etaMinutes)).size).toBe(1)
      })

      it('คืนข้อมูล Ticket, remainingMinutes และฟิลด์ของช่างครบตามสเปก', async () => {
        await addEngineers(WICHAI, SUKANYA)
        await addTicket()

        const body = await suggestions()

        expect(body.ticket).toEqual({
          code: 'ND-3001',
          siteId: 'site-vejthara-admin',
          requiresOnsite: true
        })
        expect(body.remainingMinutes).toBe(60)
        expect(byId(body, 'eng-wichai')).toEqual({
          engineerId: 'eng-wichai',
          name: 'วิชัย สายทอง',
          initials: 'วส',
          team: 'network',
          status: 'en_route',
          etaMinutes: 41,
          distanceKm: 0.12,
          sameCustomer: true,
          fitsSla: true,
          lateByMinutes: 0,
          currentSite: { id: 'site-vejthara-opd', name: 'อาคารผู้ป่วยนอก' }
        })
        const sukanya = byId(body, 'eng-sukanya')
        expect(sukanya).toMatchObject({
          status: 'available',
          etaMinutes: 20,
          sameCustomer: false,
          fitsSla: true,
          lateByMinutes: 0,
          currentSite: null
        })
        expect(sukanya.distanceKm).toBe(4.93)
      })

      it('ไม่มีช่างที่ไม่ใช่ off เลย ได้รายการว่าง', async () => {
        await addEngineers(OFF_ENGINEER)
        await addTicket()

        expect((await suggestions()).items).toEqual([])
      })

      it('Ticket ไม่ต้องไปหน้างาน ตอบ 422 ONSITE_NOT_REQUIRED', async () => {
        await addEngineers(SUKANYA)
        await addTicket({ requiresOnsite: false })

        await expectError(await suggest('ND-3001'), 422, 'ONSITE_NOT_REQUIRED')
      })

      it('Ticket ไม่มีหน้างาน ตอบ 422 SITE_REQUIRED', async () => {
        await addEngineers(SUKANYA)
        await addTicket({ siteId: null })

        await expectError(await suggest('ND-3001'), 422, 'SITE_REQUIRED')
      })

      it('ไม่พบ Ticket ตอบ 404 NOT_FOUND พร้อมเลข Ticket ในข้อความ', async () => {
        const message = await expectError(await suggest('ND-9999'), 404, 'NOT_FOUND')

        expect(message).toContain('ไม่พบ Ticket ND-9999')
      })

      it.each(['ABC-1', 'ND-', 'nd-1', 'ND-12x'])(
        'เลข Ticket ผิดรูปแบบ (%s) ตอบ 400 VALIDATION_ERROR',
        async (code) => {
          await expectError(await suggest(code), 400, 'VALIDATION_ERROR')
        }
      )
    })

    describe('AC-3 ช่างที่กำลังไปลูกค้ารายเดียวกัน', () => {
      it('sameCustomer เป็น true สำหรับ en_route และ onsite ที่ current_site_id เป็นลูกค้ารายเดียวกัน', async () => {
        await addEngineers(WICHAI, {
          id: 'eng-onsite',
          status: 'onsite',
          currentSiteId: 'site-vejthara-admin'
        })
        await addTicket()

        const body = await suggestions()

        expect(byId(body, 'eng-wichai').sameCustomer).toBe(true)
        expect(byId(body, 'eng-onsite').sameCustomer).toBe(true)
      })

      it('sameCustomer เป็น false เมื่อ en_route ไปหน้างานของลูกค้าคนละราย', async () => {
        await addEngineers({
          id: 'eng-other',
          status: 'en_route',
          lat: 13.6531,
          lng: 100.4062,
          currentSiteId: 'site-pruksa-factory'
        })
        await addTicket()

        const item = byId(await suggestions(), 'eng-other')

        expect(item.sameCustomer).toBe(false)
        expect(item.currentSite).toEqual({ id: 'site-pruksa-factory', name: 'โรงงานสมุทรสาคร' })
      })

      it('sameCustomer เป็น false เมื่อสถานะ busy แม้ current_site_id เป็นลูกค้ารายเดียวกัน', async () => {
        await addEngineers({ id: 'eng-busy', status: 'busy', currentSiteId: 'site-vejthara-opd' })
        await addTicket()

        expect(byId(await suggestions(), 'eng-busy').sameCustomer).toBe(false)
      })

      it('sameCustomer เป็น false เมื่อ available และไม่มี current_site_id', async () => {
        await addEngineers(SUKANYA)
        await addTicket()

        expect(byId(await suggestions(), 'eng-sukanya').sameCustomer).toBe(false)
      })

      it('ช่างว่างที่ไม่มี current_site_id ใช้ตำแหน่งล่าสุดคำนวณระยะ (ตัวอย่าง 1: ผู้ป่วยนอก ได้ 20 นาที 4.84 กม.)', async () => {
        await addEngineers(SUKANYA)
        await addTicket({ siteId: 'site-vejthara-opd' })

        const item = byId(await suggestions(), 'eng-sukanya')

        expect(item.etaMinutes).toBe(20)
        expect(item.distanceKm).toBe(4.84)
      })

      it('ช่างลูกค้ารายเดียวกันที่ทัน SLA ขึ้นก่อนช่างที่ ETA ต่ำกว่า (เหลือ 60 นาที: วิชัย 41 ก่อนสุกัญญา 20)', async () => {
        await addEngineers(SUKANYA, WICHAI)
        await addTicket({ reportedMinutesAgo: 60 })

        const body = await suggestions()

        expect(body.items.map((i) => i.engineerId)).toEqual(['eng-wichai', 'eng-sukanya'])
        expect(byId(body, 'eng-wichai').fitsSla).toBe(true)
      })

      it('ช่างลูกค้ารายเดียวกันที่ไม่ทัน SLA ไม่ได้ขึ้นก่อน เรียงตาม ETA ปกติ (เหลือ 30 นาที: สุกัญญา 20 ก่อน วิชัย 41 ช้า 11)', async () => {
        await addEngineers(SUKANYA, WICHAI)
        await addTicket({ reportedMinutesAgo: 90 })

        const body = await suggestions()

        expect(body.items.map((i) => i.engineerId)).toEqual(['eng-sukanya', 'eng-wichai'])
        expect(byId(body, 'eng-wichai')).toMatchObject({
          sameCustomer: true,
          fitsSla: false,
          lateByMinutes: 11
        })
      })

      it('ภายในกลุ่ม sameCustomer ที่ทัน เรียงตาม ETA (ช่าง onsite ที่หน้างานเดียวกัน ETA 40 ก่อนวิชัย 41)', async () => {
        await addEngineers(WICHAI, SUKANYA, {
          id: 'eng-onsite',
          status: 'onsite',
          currentSiteId: 'site-vejthara-admin'
        })
        await addTicket()

        const body = await suggestions()

        expect(body.items.map((i) => [i.engineerId, i.etaMinutes])).toEqual([
          ['eng-onsite', 40],
          ['eng-wichai', 41],
          ['eng-sukanya', 20]
        ])
        expect(byId(body, 'eng-onsite').distanceKm).toBe(0)
      })

      it('sameCustomer ใช้พิกัดของ current_site_id ไม่ใช่ตำแหน่งล่าสุดของช่าง (ตัวอย่าง 2: ระยะ 0.12 กม. ETA 41)', async () => {
        // ตำแหน่งล่าสุดของวิชัยอยู่ห่างจากอาคารอำนวยการมากกว่า 0.12 กม.
        await addEngineers(WICHAI)
        await addTicket()

        const item = byId(await suggestions(), 'eng-wichai')

        expect(item.distanceKm).toBe(0.12)
        expect(item.etaMinutes).toBe(41)
      })
    })

    describe('AC-4 ทันหรือไม่ทัน SLA ขั้นถึงหน้างาน', () => {
      it('remainingMinutes คือเวลาที่เหลือของขั้นถึงหน้างานตามสัญญา Premium (2 ชม.) ที่คำนวณจาก reported_at', async () => {
        await addEngineers(SUKANYA)
        await addTicket({ reportedMinutesAgo: 75 })

        expect((await suggestions()).remainingMinutes).toBe(45)
      })

      it('fitsSla เป็น true เมื่อ ETA เท่ากับเวลาที่เหลือพอดี (ETA 41 เหลือ 41)', async () => {
        await addEngineers(WICHAI)
        await addTicket({ reportedMinutesAgo: 79 })

        const body = await suggestions()

        expect(body.remainingMinutes).toBe(41)
        expect(byId(body, 'eng-wichai')).toMatchObject({
          etaMinutes: 41,
          fitsSla: true,
          lateByMinutes: 0
        })
      })

      it('เกินเวลาที่เหลือ 1 นาที fitsSla เป็น false และ lateByMinutes = 1', async () => {
        await addEngineers(WICHAI)
        await addTicket({ reportedMinutesAgo: 80 })

        const body = await suggestions()

        expect(body.remainingMinutes).toBe(40)
        expect(byId(body, 'eng-wichai')).toMatchObject({ fitsSla: false, lateByMinutes: 1 })
      })

      it('lateByMinutes = ETA - remaining เป็นจำนวนเต็มบวก (สุกัญญา ETA 20 เหลือ 5 ช้า 15)', async () => {
        await addEngineers(SUKANYA)
        await addTicket({ reportedMinutesAgo: 115 })

        const item = byId(await suggestions(), 'eng-sukanya')

        expect(item).toMatchObject({ etaMinutes: 20, fitsSla: false, lateByMinutes: 15 })
      })

      it('remaining เป็นศูนย์ ทุกคนไม่ทัน และ lateByMinutes เท่ากับ ETA', async () => {
        await addEngineers(WICHAI, SUKANYA)
        await addTicket({ reportedMinutesAgo: 120 })

        const body = await suggestions()

        expect(body.remainingMinutes).toBe(0)
        for (const item of body.items) {
          expect(item.fitsSla).toBe(false)
          expect(item.lateByMinutes).toBe(item.etaMinutes)
        }
      })

      it('remaining ติดลบ (เกิน SLA แล้ว) ทุกคนไม่ทัน lateByMinutes = ETA - remaining และเรียงตาม ETA ปกติ', async () => {
        await addEngineers(WICHAI, SUKANYA)
        await addTicket({ reportedMinutesAgo: 150 })

        const body = await suggestions()

        expect(body.remainingMinutes).toBe(-30)
        expect(body.items.every((i) => !i.fitsSla)).toBe(true)
        expect(byId(body, 'eng-wichai').lateByMinutes).toBe(71)
        expect(byId(body, 'eng-sukanya').lateByMinutes).toBe(50)
        expect(body.items.map((i) => i.engineerId)).toEqual(['eng-sukanya', 'eng-wichai'])
      })

      it('ทันแล้ว lateByMinutes เป็น 0 ไม่ใช่ค่าติดลบ', async () => {
        await addEngineers(SUKANYA)
        await addTicket({ reportedMinutesAgo: 10 })

        const item = byId(await suggestions(), 'eng-sukanya')

        expect(item.fitsSla).toBe(true)
        expect(item.lateByMinutes).toBe(0)
      })
    })
  })

  describe('POST /api/tickets/:code/dispatches', () => {
    describe('AC-5 ส่งช่างไปหน้างาน', () => {
      it('ส่งได้ ตอบ 201 พร้อมข้อมูลการส่งช่างและ ETA 41 นาที', async () => {
        await addEngineers(WICHAI)
        await addTicket()

        const res = await postDispatch('ND-3001', { engineerId: 'eng-wichai' })

        expect(res.status).toBe(201)
        expect(await res.json()).toEqual({
          id: 1,
          ticketCode: 'ND-3001',
          engineerId: 'eng-wichai',
          engineerName: 'วิชัย สายทอง',
          status: 'assigned',
          etaMinutes: 41,
          assignedAt: TEST_NOW.toISOString(),
          enRouteAt: null,
          onsiteAt: null,
          doneAt: null
        })
      })

      it('บันทึกแถวใน dispatches ด้วย ETA ตามสูตรเดียวกับ AC-1 (ช่างว่าง 20 นาที)', async () => {
        await addEngineers(SUKANYA)
        const ticket = await addTicket()

        await postDispatch('ND-3001', { engineerId: 'eng-sukanya' })

        const rows = await allDispatches()
        expect(rows).toHaveLength(1)
        expect(rows[0]).toMatchObject({
          ticketId: ticket.id,
          engineerId: 'eng-sukanya',
          status: 'assigned',
          etaMinutes: 20,
          assignedAt: TEST_NOW.toISOString(),
          enRouteAt: null,
          onsiteAt: null,
          doneAt: null
        })
      })

      it('สร้าง ticket_events 1 รายการ kind system author ระบบ ข้อความ "ส่งวิชัยไปหน้างาน (ETA 41 นาที)"', async () => {
        await addEngineers(WICHAI)
        const ticket = await addTicket()
        const before = (await eventsOf(ticket.id)).length

        await postDispatch('ND-3001', { engineerId: 'eng-wichai' })

        const events = await eventsOf(ticket.id)
        expect(events).toHaveLength(before + 1)
        expect(events.at(-1)).toMatchObject({
          kind: 'system',
          author: 'ระบบ',
          body: 'ส่งวิชัยไปหน้างาน (ETA 41 นาที)',
          createdAt: TEST_NOW.toISOString()
        })
      })

      it('ไม่พบ Ticket ตอบ 404 NOT_FOUND', async () => {
        await addEngineers(WICHAI)

        const message = await expectError(
          await postDispatch('ND-9999', { engineerId: 'eng-wichai' }),
          404,
          'NOT_FOUND'
        )

        expect(message).toContain('ไม่พบ Ticket ND-9999')
      })

      it('Ticket ไม่ต้องไปหน้างาน ตอบ 422 ONSITE_NOT_REQUIRED และไม่สร้างข้อมูล', async () => {
        await addEngineers(WICHAI)
        const ticket = await addTicket({ requiresOnsite: false })
        const before = (await eventsOf(ticket.id)).length

        const message = await expectError(
          await postDispatch('ND-3001', { engineerId: 'eng-wichai' }),
          422,
          'ONSITE_NOT_REQUIRED'
        )

        expect(message).toContain('ND-3001')
        expect(await allDispatches()).toHaveLength(0)
        expect(await eventsOf(ticket.id)).toHaveLength(before)
      })

      it('ส่งซ้ำขณะยังไม่จบ ตอบ 409 DISPATCH_ALREADY_ACTIVE และข้อมูลไม่เปลี่ยน', async () => {
        await addEngineers(WICHAI, SUKANYA)
        const ticket = await addTicket()
        await postDispatch('ND-3001', { engineerId: 'eng-wichai' })
        const eventsBefore = await eventsOf(ticket.id)
        const dispatchesBefore = await allDispatches()

        const message = await expectError(
          await postDispatch('ND-3001', { engineerId: 'eng-sukanya' }),
          409,
          'DISPATCH_ALREADY_ACTIVE'
        )

        expect(message).toContain('ND-3001')
        expect(await allDispatches()).toEqual(dispatchesBefore)
        expect(await eventsOf(ticket.id)).toEqual(eventsBefore)
      })

      it.each(['assigned', 'en_route', 'onsite'] as const)(
        'มีการส่งช่างสถานะ %s อยู่แล้ว ส่งใหม่ไม่ได้ (409)',
        async (status) => {
          await addEngineers(WICHAI, SUKANYA)
          const ticket = await addTicket()
          await addDispatch(ticket.id, { status })

          await expectError(
            await postDispatch('ND-3001', { engineerId: 'eng-sukanya' }),
            409,
            'DISPATCH_ALREADY_ACTIVE'
          )
        }
      )

      it('ส่งใหม่ได้หลังงานเดิมเป็น done (ได้ 201 และมี 2 แถว)', async () => {
        await addEngineers(WICHAI, SUKANYA)
        const ticket = await addTicket()
        await addDispatch(ticket.id, { status: 'done' })

        const res = await postDispatch('ND-3001', { engineerId: 'eng-sukanya' })

        expect(res.status).toBe(201)
        expect(await allDispatches()).toHaveLength(2)
      })

      it('Ticket อื่นส่งช่างได้แม้ Ticket นี้มีงานที่ยังไม่จบ', async () => {
        await addEngineers(WICHAI)
        const first = await addTicket({ code: 'ND-3001' })
        await addTicket({ code: 'ND-3002' })
        await addDispatch(first.id, { status: 'en_route' })

        const res = await postDispatch('ND-3002', { engineerId: 'eng-wichai' })

        expect(res.status).toBe(201)
      })

      it('ช่างสถานะ off ตอบ 422 ENGINEER_OFF และไม่สร้างข้อมูล', async () => {
        await addEngineers(OFF_ENGINEER)
        const ticket = await addTicket()
        const before = (await eventsOf(ticket.id)).length

        await expectError(
          await postDispatch('ND-3001', { engineerId: 'eng-kittipong' }),
          422,
          'ENGINEER_OFF'
        )

        expect(await allDispatches()).toHaveLength(0)
        expect(await eventsOf(ticket.id)).toHaveLength(before)
      })

      it('ไม่พบช่าง ตอบ 422 ENGINEER_NOT_FOUND', async () => {
        await addTicket()

        await expectError(
          await postDispatch('ND-3001', { engineerId: 'eng-nobody' }),
          422,
          'ENGINEER_NOT_FOUND'
        )
        expect(await allDispatches()).toHaveLength(0)
      })

      it('Ticket ไม่มีหน้างาน ตอบ 422 SITE_REQUIRED', async () => {
        await addEngineers(WICHAI)
        await addTicket({ siteId: null })

        await expectError(
          await postDispatch('ND-3001', { engineerId: 'eng-wichai' }),
          422,
          'SITE_REQUIRED'
        )
        expect(await allDispatches()).toHaveLength(0)
      })

      it('ลำดับตรวจ: ONSITE_NOT_REQUIRED มาก่อน ENGINEER_NOT_FOUND', async () => {
        await addTicket({ requiresOnsite: false })

        await expectError(
          await postDispatch('ND-3001', { engineerId: 'eng-nobody' }),
          422,
          'ONSITE_NOT_REQUIRED'
        )
      })

      it('ลำดับตรวจ: DISPATCH_ALREADY_ACTIVE มาก่อน ENGINEER_NOT_FOUND', async () => {
        await addEngineers(WICHAI)
        const ticket = await addTicket()
        await addDispatch(ticket.id, { status: 'assigned' })

        await expectError(
          await postDispatch('ND-3001', { engineerId: 'eng-nobody' }),
          409,
          'DISPATCH_ALREADY_ACTIVE'
        )
      })

      it('ลำดับตรวจ: ENGINEER_OFF มาก่อน SITE_REQUIRED', async () => {
        await addEngineers(OFF_ENGINEER)
        await addTicket({ siteId: null })

        await expectError(
          await postDispatch('ND-3001', { engineerId: 'eng-kittipong' }),
          422,
          'ENGINEER_OFF'
        )
      })

      it('ฐานข้อมูลกันการส่งช่างที่ยังไม่จบซ้ำต่อ Ticket (Unique partial index)', async () => {
        await addEngineers(WICHAI)
        const ticket = await addTicket()
        await addDispatch(ticket.id, { status: 'assigned' })

        await expect(addDispatch(ticket.id, { status: 'en_route' })).rejects.toThrow()
        // แถวที่ done ไม่ติด index จึงเพิ่มได้ไม่จำกัด
        await expect(addDispatch(ticket.id, { status: 'done' })).resolves.toBeDefined()
        await expect(addDispatch(ticket.id, { status: 'done' })).resolves.toBeDefined()
      })

      it('เลข Ticket ผิดรูปแบบ ตอบ 400 VALIDATION_ERROR', async () => {
        await expectError(
          await postDispatch('ABC-1', { engineerId: 'eng-wichai' }),
          400,
          'VALIDATION_ERROR'
        )
      })

      it.each([
        ['ไม่ส่ง engineerId', {}],
        ['engineerId ว่าง', { engineerId: '' }],
        ['engineerId ผิดชนิด', { engineerId: 123 }],
        ['engineerId เป็น null', { engineerId: null }]
      ])('Body ไม่ถูกต้อง (%s) ตอบ 400 VALIDATION_ERROR', async (_name, body) => {
        await addEngineers(WICHAI)
        await addTicket()

        await expectError(await postDispatch('ND-3001', body), 400, 'VALIDATION_ERROR')
        expect(await allDispatches()).toHaveLength(0)
      })

      it('JSON เสียตอบ 400 INVALID_JSON', async () => {
        await addTicket()

        await expectError(await postDispatch('ND-3001', '{engineerId:'), 400, 'INVALID_JSON')
      })
    })
  })

  describe('PATCH /api/dispatches/:id', () => {
    type DispatchBody = {
      id: number
      ticketCode: string
      engineerId: string
      engineerName: string
      status: DispatchStatus
      etaMinutes: number
      assignedAt: string
      enRouteAt: string | null
      onsiteAt: string | null
      doneAt: string | null
    }

    const at = (iso: string) => {
      clock = new Date(iso)
      vi.setSystemTime(clock)
      return clock.toISOString()
    }

    describe('AC-6 เปลี่ยนสถานะการส่งช่าง', () => {
      it('เดินครบ 4 ขั้น assigned -> en_route -> onsite -> done สำเร็จ พร้อมบันทึกเวลาแต่ละขั้น', async () => {
        await addEngineers(WICHAI)
        const ticket = await addTicket()
        await postDispatch('ND-3001', { engineerId: 'eng-wichai' })

        const enRouteAt = at('2026-12-03T07:10:00.000Z')
        const r1 = await patchDispatch(1, { status: 'en_route' })
        expect(r1.status).toBe(200)
        expect((await r1.json()) as DispatchBody).toMatchObject({
          id: 1,
          ticketCode: 'ND-3001',
          engineerId: 'eng-wichai',
          engineerName: 'วิชัย สายทอง',
          status: 'en_route',
          assignedAt: TEST_NOW.toISOString(),
          enRouteAt,
          onsiteAt: null,
          doneAt: null
        })

        const onsiteAt = at('2026-12-03T07:40:00.000Z')
        const r2 = await patchDispatch(1, { status: 'onsite' })
        expect(r2.status).toBe(200)
        expect((await r2.json()) as DispatchBody).toMatchObject({
          status: 'onsite',
          enRouteAt,
          onsiteAt,
          doneAt: null
        })

        const doneAt = at('2026-12-03T09:00:00.000Z')
        const r3 = await patchDispatch(1, { status: 'done' })
        expect(r3.status).toBe(200)
        expect((await r3.json()) as DispatchBody).toMatchObject({
          status: 'done',
          enRouteAt,
          onsiteAt,
          doneAt
        })

        const [row] = await allDispatches()
        expect(row).toMatchObject({ status: 'done', enRouteAt, onsiteAt, doneAt })
        expect(await eventsOf(ticket.id)).toHaveLength(1 + 4)
      })

      it('ทุกการเปลี่ยนสถานะสร้าง ticket_events 1 รายการ (system / ระบบ) ด้วยข้อความและเวลาที่ตรงกัน', async () => {
        await addEngineers(WICHAI)
        const ticket = await addTicket()
        await addDispatch(ticket.id, { status: 'assigned' })
        const steps: [DispatchStatus, string, string][] = [
          ['en_route', 'วิชัยออกเดินทางไปหน้างาน', '2026-12-03T07:10:00.000Z'],
          ['onsite', 'วิชัยถึงหน้างานแล้ว', '2026-12-03T07:40:00.000Z'],
          ['done', 'วิชัยแก้ไขเสร็จแล้ว', '2026-12-03T09:00:00.000Z']
        ]

        for (const [status, body, time] of steps) {
          const before = (await eventsOf(ticket.id)).length
          at(time)

          expect((await patchDispatch(1, { status })).status).toBe(200)

          const events = await eventsOf(ticket.id)
          expect(events).toHaveLength(before + 1)
          expect(events.at(-1)).toMatchObject({
            kind: 'system',
            author: 'ระบบ',
            body,
            createdAt: time
          })
        }
      })

      it('เมื่อเป็น onsite บันทึก tickets.onsite_at เป็นเวลาปัจจุบัน', async () => {
        await addEngineers(WICHAI)
        const ticket = await addTicket()
        await addDispatch(ticket.id, { status: 'en_route' })
        const time = at('2026-12-03T07:40:00.000Z')

        await patchDispatch(1, { status: 'onsite' })

        expect((await ticketById(ticket.id)).onsiteAt).toBe(time)
      })

      it('เปลี่ยนเป็น en_route และ done ไม่แตะ tickets.onsite_at', async () => {
        await addEngineers(WICHAI)
        const ticket = await addTicket()
        await addDispatch(ticket.id, { status: 'assigned' })

        await patchDispatch(1, { status: 'en_route' })
        expect((await ticketById(ticket.id)).onsiteAt).toBeNull()

        await patchDispatch(1, { status: 'onsite' })
        const afterOnsite = (await ticketById(ticket.id)).onsiteAt
        expect(afterOnsite).not.toBeNull()

        at('2026-12-03T09:00:00.000Z')
        await patchDispatch(1, { status: 'done' })
        expect((await ticketById(ticket.id)).onsiteAt).toBe(afterOnsite)
      })

      it('ถ้า tickets.onsite_at มีค่าอยู่แล้ว เก็บค่าแรกไม่เขียนทับ', async () => {
        await addEngineers(WICHAI)
        const first = '2026-12-03T05:00:00.000Z'
        const ticket = await addTicket({ onsiteAt: first })
        await addDispatch(ticket.id, { status: 'en_route' })
        at('2026-12-03T07:40:00.000Z')

        const res = await patchDispatch(1, { status: 'onsite' })

        expect(res.status).toBe(200)
        expect((await ticketById(ticket.id)).onsiteAt).toBe(first)
      })

      const invalidTransitions: [DispatchStatus, DispatchStatus][] = [
        ['assigned', 'onsite'],
        ['assigned', 'done'],
        ['assigned', 'assigned'],
        ['en_route', 'assigned'],
        ['en_route', 'done'],
        ['en_route', 'en_route'],
        ['onsite', 'assigned'],
        ['onsite', 'en_route'],
        ['onsite', 'onsite'],
        ['done', 'assigned'],
        ['done', 'en_route'],
        ['done', 'onsite'],
        ['done', 'done']
      ]

      it.each(invalidTransitions)(
        'เปลี่ยนจาก %s เป็น %s ไม่ได้ ตอบ 409 INVALID_TRANSITION และข้อมูลไม่เปลี่ยน',
        async (from, to) => {
          await addEngineers(WICHAI)
          const ticket = await addTicket()
          await addDispatch(ticket.id, { status: from })
          const dispatchesBefore = await allDispatches()
          const eventsBefore = await eventsOf(ticket.id)
          const ticketBefore = await ticketById(ticket.id)

          await expectError(await patchDispatch(1, { status: to }), 409, 'INVALID_TRANSITION')

          expect(await allDispatches()).toEqual(dispatchesBefore)
          expect(await eventsOf(ticket.id)).toEqual(eventsBefore)
          expect(await ticketById(ticket.id)).toEqual(ticketBefore)
        }
      )

      it('ข้อความ INVALID_TRANSITION บอกสถานะเดิม สถานะที่ขอ และสิ่งที่ต้องทำต่อ', async () => {
        await addEngineers(WICHAI)
        const ticket = await addTicket()
        await addDispatch(ticket.id, { status: 'assigned' })

        const message = await expectError(
          await patchDispatch(1, { status: 'onsite' }),
          409,
          'INVALID_TRANSITION'
        )

        expect(message).toContain('assigned')
        expect(message).toContain('onsite')
        expect(message).toContain('en_route')
      })

      it('ข้ามขั้นไป onsite แล้วไม่เขียน tickets.onsite_at', async () => {
        await addEngineers(WICHAI)
        const ticket = await addTicket()
        await addDispatch(ticket.id, { status: 'assigned' })

        await patchDispatch(1, { status: 'onsite' })

        expect((await ticketById(ticket.id)).onsiteAt).toBeNull()
      })

      it('ไม่พบ dispatch ตอบ 404 NOT_FOUND พร้อมรหัสในข้อความ', async () => {
        const message = await expectError(
          await patchDispatch(99, { status: 'en_route' }),
          404,
          'NOT_FOUND'
        )

        expect(message).toContain('ไม่พบการส่งช่าง')
        expect(message).toContain('99')
      })

      it.each(['abc', '0', '-1', '1.5'])('id ไม่ถูกต้อง (%s) ตอบ 400 VALIDATION_ERROR', async (id) => {
        await expectError(await patchDispatch(id, { status: 'en_route' }), 400, 'VALIDATION_ERROR')
      })

      it.each([
        ['ไม่ส่ง status', {}],
        ['status ไม่อยู่ในรายการ', { status: 'flying' }],
        ['status ผิดชนิด', { status: 2 }]
      ])('Body ไม่ถูกต้อง (%s) ตอบ 400 VALIDATION_ERROR', async (_name, body) => {
        await addEngineers(WICHAI)
        const ticket = await addTicket()
        await addDispatch(ticket.id, { status: 'assigned' })

        await expectError(await patchDispatch(1, body), 400, 'VALIDATION_ERROR')
        expect((await allDispatches())[0]!.status).toBe('assigned')
      })

      it('JSON เสียตอบ 400 INVALID_JSON', async () => {
        await expectError(await patchDispatch(1, '{status:'), 400, 'INVALID_JSON')
      })
    })
  })
})
