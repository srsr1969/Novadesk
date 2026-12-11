import { and, asc, eq, ne, or, sql, type SQL, type SQLWrapper } from 'drizzle-orm'
import type { Db } from '../../db/client'
import { contracts, customers, engineers, sites, ticketEvents, tickets } from '../../db/schema'
import { notFound, unprocessable } from '../../lib/errors'
import { bangkokDate } from '../../lib/thai-date'
import { formatThaiDate, toTicketRow } from '../../legacy/ticket-utils'
import { isContractActive } from '../contracts/contract-service'
import { loadHolidays } from '../sla/holiday-service'
import { calcSla } from '../sla/sla-engine'
import { nextTicketCode } from './ticket-code'
import type { CreateTicketInput, ListTicketsQuery } from './ticket-schema'

type NewTicket = typeof tickets.$inferInsert

const ticketRows = (db: Db) =>
  db
    .select({ ticket: tickets, customer: customers, contract: contracts, engineer: engineers })
    .from(tickets)
    .innerJoin(customers, eq(tickets.customerId, customers.id))
    .innerJoin(contracts, eq(tickets.contractId, contracts.id))
    .leftJoin(engineers, eq(tickets.engineerId, engineers.id))

/** ใส่ \ หน้า % _ \ เพื่อให้คำค้นเป็นตัวอักษรจริง ไม่ใช่ wildcard ของ LIKE */
const escapeLike = (text: string) => text.replace(/[\\%_]/g, (char) => `\\${char}`)

const containsText = (column: SQLWrapper, text: string) =>
  sql`${column} LIKE ${`%${escapeLike(text)}%`} ESCAPE '\\'`

const codeNumber = (code: string) => Number(code.slice('ND-'.length))

/**
 * รายการ Ticket ตามเงื่อนไข เรียงตามเวลาที่เหลือของ SLA ขั้นถัดไป น้อยไปมาก
 * Ticket ที่หยุดนับ SLA อยู่ท้ายสุด เวลาเท่ากันให้เลขใหม่ก่อน
 * ไม่ระบุ status จะไม่รวม Ticket ที่แก้ไขแล้ว (resolved)
 * (ประกอบแถวด้วย legacy/ticket-utils แต่ SLA คำนวณด้วย modules/sla)
 */
export const listTickets = async (db: Db, now: Date, filters: ListTicketsQuery = {}) => {
  const conditions: (SQL | undefined)[] = [
    filters.status ? eq(tickets.status, filters.status) : ne(tickets.status, 'resolved'),
    filters.tier ? eq(contracts.tier, filters.tier) : undefined,
    filters.customerId ? eq(tickets.customerId, filters.customerId) : undefined
  ]
  if (filters.q) {
    conditions.push(
      or(
        containsText(tickets.code, filters.q),
        containsText(tickets.title, filters.q),
        containsText(customers.name, filters.q),
        containsText(contracts.number, filters.q)
      )
    )
  }

  const [rows, holidaySet] = await Promise.all([
    ticketRows(db).where(and(...conditions)),
    loadHolidays(db)
  ])
  return rows
    .map((row) => ({
      ...toTicketRow(row, now),
      sla: calcSla(row.ticket, row.contract.tier, now, holidaySet)
    }))
    .sort((a, b) => {
      const aPaused = a.sla.state === 'paused'
      const bPaused = b.sla.state === 'paused'
      if (aPaused !== bPaused) return aPaused ? 1 : -1
      if (!aPaused && a.sla.remainingMinutes !== b.sla.remainingMinutes) {
        return a.sla.remainingMinutes - b.sla.remainingMinutes
      }
      return codeNumber(b.code) - codeNumber(a.code)
    })
}

/**
 * ตรวจว่า Ticket ผูกกับลูกค้าและสัญญาที่ใช้งานอยู่ได้ ไม่เช่นนั้นโยน 422 พร้อมข้อความไทย
 * ตรวจครบก่อนออกเลข Ticket เพื่อไม่ให้เลขเว้นช่วง
 */
const requireActiveContract = async (db: Db, input: CreateTicketInput, now: Date) => {
  const [customer] = await db.select().from(customers).where(eq(customers.id, input.customerId))
  if (!customer) {
    throw unprocessable(
      'CUSTOMER_NOT_FOUND',
      `บันทึกไม่ได้ ไม่พบลูกค้ารหัส ${input.customerId} เลือกลูกค้าจากรายการอีกครั้ง`
    )
  }

  const [contract] = await db.select().from(contracts).where(eq(contracts.id, input.contractId))
  if (!contract) {
    throw unprocessable(
      'CONTRACT_NOT_FOUND',
      `บันทึกไม่ได้ ไม่พบสัญญารหัส ${input.contractId} เลือกสัญญาจากรายการอีกครั้ง`
    )
  }
  if (contract.customerId !== customer.id) {
    throw unprocessable(
      'CONTRACT_CUSTOMER_MISMATCH',
      `บันทึกไม่ได้ สัญญา ${contract.number} ไม่ใช่ของ ${customer.name} เลือกสัญญาของลูกค้ารายนี้ หรือเปลี่ยนลูกค้าให้ตรงกับสัญญา`
    )
  }

  if (input.siteId) {
    const [site] = await db.select().from(sites).where(eq(sites.id, input.siteId))
    if (!site || site.customerId !== customer.id) {
      throw unprocessable(
        'SITE_CUSTOMER_MISMATCH',
        `บันทึกไม่ได้ หน้างานที่เลือกไม่ใช่ของ ${customer.name} เลือกหน้างานของลูกค้ารายนี้ หรือไม่ต้องระบุหน้างาน`
      )
    }
  }

  const today = bangkokDate(now)
  if (!isContractActive(contract, today)) {
    const reason =
      today > contract.endDate
        ? `สิ้นสุดแล้วเมื่อ ${formatThaiDate(contract.endDate)}`
        : `ยังไม่เริ่มมีผล (เริ่ม ${formatThaiDate(contract.startDate)})`
    throw unprocessable(
      'CONTRACT_NOT_ACTIVE',
      `บันทึกไม่ได้ สัญญา ${contract.number} ${reason} เลือกสัญญาที่ยังใช้งานอยู่ หรือแจ้งผู้ดูแลลูกค้า`
    )
  }
  return contract
}

const MAX_CODE_ATTEMPTS = 3

const isUniqueViolation = (err: unknown) => {
  const cause = err instanceof Error && err.cause instanceof Error ? err.cause : err
  return cause instanceof Error && /UNIQUE constraint failed/.test(cause.message)
}

/** ออกเลขแล้วบันทึก ถ้าเลขชนกับคำขออื่นที่สร้างพร้อมกันให้ออกเลขใหม่ ลองไม่เกิน 3 ครั้ง */
const insertWithNewCode = async (db: Db, build: (code: string) => NewTicket) => {
  for (let attempt = 1; ; attempt++) {
    try {
      return await db
        .insert(tickets)
        .values(build(await nextTicketCode(db)))
        .returning()
    } catch (err) {
      if (!isUniqueViolation(err) || attempt >= MAX_CODE_ATTEMPTS) throw err
    }
  }
}

/**
 * สร้าง Ticket ใหม่พร้อมบันทึกเหตุการณ์ "รับแจ้งเหตุ"
 *
 * ขั้นตอน
 * 1. ตรวจลูกค้าและสัญญา (ต้องเป็นของลูกค้าและยังไม่สิ้นสุด) ไม่ผ่านโยน 422
 * 2. ออกเลข Ticket ถัดไปด้วย nextTicketCode
 * 3. บันทึก Ticket สถานะ new พร้อมเวลารับแจ้ง
 * 4. บันทึกเหตุการณ์ของระบบใน ticket_events
 */
export const createTicket = async (db: Db, input: CreateTicketInput, now: Date) => {
  const reportedAt = now.toISOString()
  const contract = await requireActiveContract(db, input, now)
  const [ticket] = await insertWithNewCode(db, (code) => ({
    code,
    customerId: input.customerId,
    contractId: input.contractId,
    siteId: input.siteId ?? null,
    title: input.title,
    description: input.description ?? '',
    priority: input.priority,
    requiresOnsite: input.requiresOnsite,
    channel: input.channel,
    status: 'new',
    reportedAt
  }))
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

/** รายละเอียด Ticket พร้อมลูกค้า สัญญา หน้างาน ช่าง SLA และประวัติ */
export const getTicketByCode = async (db: Db, code: string, now: Date) => {
  const [row] = await ticketRows(db).where(eq(tickets.code, code))
  if (!row) throw notFound(`ไม่พบ Ticket ${code} ตรวจเลข Ticket อีกครั้ง`)

  const [site] = row.ticket.siteId
    ? await db.select().from(sites).where(eq(sites.id, row.ticket.siteId))
    : []
  const events = await db
    .select()
    .from(ticketEvents)
    .where(eq(ticketEvents.ticketId, row.ticket.id))
    .orderBy(asc(ticketEvents.createdAt), asc(ticketEvents.id))

  return {
    ...row.ticket,
    customer: row.customer,
    contract: row.contract,
    site: site ?? null,
    engineer: row.engineer,
    sla: calcSla(row.ticket, row.contract.tier, now, await loadHolidays(db)),
    events
  }
}
