import { and, desc, eq, isNull, ne } from 'drizzle-orm'
import type { Db } from '../../db/client'
import {
  contracts,
  DISPATCH_STATUSES,
  dispatches,
  engineers,
  sites,
  ticketEvents,
  tickets,
  type DispatchStatus,
  type Engineer,
  type Site
} from '../../db/schema'
import { conflict, notFound, unprocessable } from '../../lib/errors'
import { calcSla } from '../../legacy/sla'
import { calcEtaMinutes, haversineKm } from './eta'

type Point = { lat: number; lng: number }

const firstName = (fullName: string) => fullName.split(' ')[0] ?? fullName

const isUniqueViolation = (err: unknown) => {
  const cause = err instanceof Error && err.cause instanceof Error ? err.cause : err
  return cause instanceof Error && /UNIQUE constraint failed/.test(cause.message)
}

/** Ticket ที่ผ่านเงื่อนไข "ต้องไปหน้างาน" และมีหน้างานแล้ว พร้อมพิกัดหน้างานและระดับสัญญา */
const loadTicket = async (db: Db, code: string) => {
  const [row] = await db
    .select({ ticket: tickets, tier: contracts.tier })
    .from(tickets)
    .innerJoin(contracts, eq(tickets.contractId, contracts.id))
    .where(eq(tickets.code, code))
  if (!row) throw notFound(`ไม่พบ Ticket ${code} ตรวจเลข Ticket อีกครั้ง`)
  const { ticket, tier } = row
  if (!ticket.requiresOnsite) {
    throw unprocessable(
      'ONSITE_NOT_REQUIRED',
      `ส่งช่างไม่ได้ ${ticket.code} ไม่ได้ระบุว่าต้องไปหน้างาน ให้แก้ Ticket ให้ระบุ "ต้องไปหน้างาน" ก่อน หรือแก้ไขจากระยะไกล`
    )
  }
  return { ticket, tier }
}

const requireSite = async (db: Db, ticket: { code: string; siteId: string | null }) => {
  const [site] = ticket.siteId
    ? await db.select().from(sites).where(eq(sites.id, ticket.siteId))
    : []
  if (!site) {
    throw unprocessable(
      'SITE_REQUIRED',
      `ส่งช่างไม่ได้ ${ticket.code} ยังไม่ระบุหน้างาน ระบุหน้างานให้ Ticket ก่อน`
    )
  }
  return site
}

/**
 * ETA ของช่างไปหน้างานของ Ticket
 * ช่างที่กำลังเดินทางหรืออยู่หน้างานของลูกค้ารายเดียวกัน ใช้พิกัดหน้างานนั้นเป็นจุดเริ่ม (AC-3)
 */
const estimate = (
  engineer: Engineer,
  engineerSite: Site | null,
  target: Site,
  customerId: string
) => {
  const sameCustomer =
    (engineer.status === 'en_route' || engineer.status === 'onsite') &&
    engineerSite !== null &&
    engineerSite.customerId === customerId
  const start: Point = sameCustomer && engineerSite ? engineerSite : engineer
  const distanceKm = haversineKm(start.lat, start.lng, target.lat, target.lng)
  const etaMinutes = calcEtaMinutes({ distanceKm, engineerStatus: engineer.status })
  return { sameCustomer, distanceKm, etaMinutes }
}

/** แนะนำช่างที่ไม่ใช่ off เรียงตาม ETA โดยช่างลูกค้ารายเดียวกันที่ทัน SLA ขึ้นก่อน (AC-1, AC-3, AC-4) */
export const suggestEngineers = async (db: Db, code: string, now: Date) => {
  const { ticket, tier } = await loadTicket(db, code)
  const target = await requireSite(db, ticket)

  // TODO: เวลาเหลือเมื่อ Ticket ยังไม่ตอบรับ/ไม่ใช่ขั้นถึงหน้างานรอทีมตัดสิน (docs/specs/dispatch.md หัวข้อ 8 ข้อ 5, 7)
  // ตอนนี้ถือว่าตอบรับแล้วและยังไม่ถึงหน้างาน เพื่อให้ calcSla เดิมคืนเวลาของขั้นถึงหน้างาน
  const remainingMinutes = calcSla(
    {
      ...ticket,
      acknowledgedAt: ticket.acknowledgedAt ?? ticket.reportedAt,
      onsiteAt: null
    },
    tier,
    now
  ).remainingMinutes

  const rows = await db
    .select({ engineer: engineers, site: sites })
    .from(engineers)
    .leftJoin(sites, eq(engineers.currentSiteId, sites.id))
    .where(ne(engineers.status, 'off'))

  const items = rows
    .map(({ engineer, site }) => {
      const { sameCustomer, distanceKm, etaMinutes } = estimate(
        engineer,
        site,
        target,
        ticket.customerId
      )
      const fitsSla = etaMinutes <= remainingMinutes
      return {
        engineerId: engineer.id,
        name: engineer.name,
        initials: engineer.initials,
        team: engineer.team,
        status: engineer.status,
        etaMinutes,
        distanceKm: Math.round(distanceKm * 100) / 100,
        sameCustomer,
        fitsSla,
        lateByMinutes: fitsSla ? 0 : etaMinutes - remainingMinutes,
        currentSite: site ? { id: site.id, name: site.name } : null
      }
    })
    .sort((a, b) => {
      const aFirst = a.sameCustomer && a.fitsSla
      const bFirst = b.sameCustomer && b.fitsSla
      if (aFirst !== bFirst) return aFirst ? -1 : 1
      if (a.etaMinutes !== b.etaMinutes) return a.etaMinutes - b.etaMinutes
      return a.engineerId < b.engineerId ? -1 : a.engineerId > b.engineerId ? 1 : 0
    })

  return {
    ticket: { code: ticket.code, siteId: ticket.siteId, requiresOnsite: ticket.requiresOnsite },
    remainingMinutes,
    items
  }
}

const toDispatchBody = (row: {
  dispatch: typeof dispatches.$inferSelect
  ticketCode: string
  engineerName: string
}) => ({
  id: row.dispatch.id,
  ticketCode: row.ticketCode,
  engineerId: row.dispatch.engineerId,
  engineerName: row.engineerName,
  status: row.dispatch.status,
  etaMinutes: row.dispatch.etaMinutes,
  assignedAt: row.dispatch.assignedAt,
  enRouteAt: row.dispatch.enRouteAt,
  onsiteAt: row.dispatch.onsiteAt,
  doneAt: row.dispatch.doneAt
})

const dispatchRow = (db: Db) =>
  db
    .select({ dispatch: dispatches, ticketCode: tickets.code, engineerName: engineers.name })
    .from(dispatches)
    .innerJoin(tickets, eq(dispatches.ticketId, tickets.id))
    .innerJoin(engineers, eq(dispatches.engineerId, engineers.id))

const alreadyActive = (code: string) =>
  conflict(
    'DISPATCH_ALREADY_ACTIVE',
    `ส่งช่างไม่ได้ ${code} มีช่างที่ส่งไปแล้วและยังไม่จบงาน รอให้งานเดิมจบ (สถานะ done) ก่อนส่งช่างคนใหม่`
  )

/**
 * ส่งช่างไปหน้างาน (AC-5)
 * ลำดับตรวจ: ไม่พบ Ticket, ไม่ต้องไปหน้างาน, มีงานค้าง, ไม่พบช่าง, ช่าง off, ไม่มีหน้างาน
 */
export const createDispatch = async (db: Db, code: string, engineerId: string, now: Date) => {
  const { ticket } = await loadTicket(db, code)

  const [active] = await db
    .select({ id: dispatches.id })
    .from(dispatches)
    .where(and(eq(dispatches.ticketId, ticket.id), ne(dispatches.status, 'done')))
  if (active) throw alreadyActive(ticket.code)

  const [found] = await db
    .select({ engineer: engineers, site: sites })
    .from(engineers)
    .leftJoin(sites, eq(engineers.currentSiteId, sites.id))
    .where(eq(engineers.id, engineerId))
  if (!found) {
    throw unprocessable(
      'ENGINEER_NOT_FOUND',
      `ส่งช่างไม่ได้ ไม่พบช่างรหัส ${engineerId} เลือกช่างจากรายการแนะนำอีกครั้ง`
    )
  }
  const { engineer, site } = found
  if (engineer.status === 'off') {
    throw unprocessable(
      'ENGINEER_OFF',
      `ส่งช่างไม่ได้ ${engineer.name} ไม่ได้เข้างาน เลือกช่างคนอื่นจากรายการแนะนำ`
    )
  }
  const target = await requireSite(db, ticket)

  const { etaMinutes } = estimate(engineer, site, target, ticket.customerId)
  const timestamp = now.toISOString()

  try {
    const id = await db.transaction(async (tx) => {
      const [created] = await tx
        .insert(dispatches)
        .values({
          ticketId: ticket.id,
          engineerId: engineer.id,
          status: 'assigned',
          etaMinutes,
          assignedAt: timestamp
        })
        .returning({ id: dispatches.id })
      if (!created) throw new Error('บันทึกการส่งช่างไม่สำเร็จ')
      await tx.insert(ticketEvents).values({
        ticketId: ticket.id,
        kind: 'system',
        author: 'ระบบ',
        body: `ส่ง${firstName(engineer.name)}ไปหน้างาน (ETA ${etaMinutes} นาที)`,
        createdAt: timestamp
      })
      return created.id
    })
    return await getDispatch(db, id)
  } catch (err) {
    // ส่งช่างพร้อมกัน 2 คำขอ: Unique index ของฐานข้อมูลกันไว้
    if (isUniqueViolation(err)) throw alreadyActive(ticket.code)
    throw err
  }
}

/** การส่งช่างทั้งหมด ใหม่สุดก่อน */
export const listDispatches = async (db: Db) => {
  const rows = await dispatchRow(db).orderBy(desc(dispatches.id))
  return rows.map(toDispatchBody)
}

export const getDispatch = async (db: Db, id: number) => {
  const [row] = await dispatchRow(db).where(eq(dispatches.id, id))
  if (!row) throw notFound(`ไม่พบการส่งช่างรหัส ${id} ตรวจรหัสอีกครั้ง`)
  return toDispatchBody(row)
}

const STATUS_COLUMN = {
  assigned: 'assignedAt',
  en_route: 'enRouteAt',
  onsite: 'onsiteAt',
  done: 'doneAt'
} as const

const EVENT_TEXT: Record<DispatchStatus, string> = {
  assigned: 'รับงานแล้ว',
  en_route: 'ออกเดินทางไปหน้างาน',
  onsite: 'ถึงหน้างานแล้ว',
  done: 'แก้ไขเสร็จแล้ว'
}

/**
 * เปลี่ยนสถานะการส่งช่างทีละขั้น assigned -> en_route -> onsite -> done (AC-6)
 * ถึง onsite บันทึก onsite_at ของ Ticket (ไม่เขียนทับค่าเดิม) และทุกขั้นสร้างเหตุการณ์ใน ticket_events
 */
export const updateDispatchStatus = async (
  db: Db,
  id: number,
  status: DispatchStatus,
  now: Date
) => {
  const [row] = await dispatchRow(db).where(eq(dispatches.id, id))
  if (!row) throw notFound(`ไม่พบการส่งช่างรหัส ${id} ตรวจรหัสอีกครั้ง`)

  const current = row.dispatch.status
  const next = DISPATCH_STATUSES[DISPATCH_STATUSES.indexOf(current) + 1]
  if (status !== next) {
    const hint = next ? `ต้องเปลี่ยนเป็น ${next} ก่อน` : 'งานนี้จบแล้ว ถ้ายังต้องไปหน้างานอีกให้ส่งช่างใหม่'
    throw conflict('INVALID_TRANSITION', `เปลี่ยนสถานะไม่ได้ จาก ${current} เป็น ${status} ${hint}`)
  }

  const timestamp = now.toISOString()
  await db.transaction(async (tx) => {
    await tx
      .update(dispatches)
      .set({ status, [STATUS_COLUMN[status]]: timestamp })
      .where(eq(dispatches.id, id))
    if (status === 'onsite') {
      await tx
        .update(tickets)
        .set({ onsiteAt: timestamp })
        .where(and(eq(tickets.id, row.dispatch.ticketId), isNull(tickets.onsiteAt)))
    }
    await tx.insert(ticketEvents).values({
      ticketId: row.dispatch.ticketId,
      kind: 'system',
      author: 'ระบบ',
      body: `${firstName(row.engineerName)}${EVENT_TEXT[status]}`,
      createdAt: timestamp
    })
  })
  return getDispatch(db, id)
}
