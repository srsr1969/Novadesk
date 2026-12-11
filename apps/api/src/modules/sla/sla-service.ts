import { and, eq, gte, ne, or, sql, type SQL } from 'drizzle-orm'
import type { Db } from '../../db/client'
import { alertRules, contracts, customers, tickets } from '../../db/schema'
import { notFound } from '../../lib/errors'
import { listTickets } from '../tickets/ticket-service'
import { loadHolidays } from './holiday-service'
import { metSla } from './sla-compliance'
import { calcSla, tierTable } from './sla-engine'
import type { SummaryQuery } from './sla-schema'

const WINDOW_DAYS = 30
const WARNING_MINUTES = 60
const COMPLIANCE_TARGET_PERCENT = 95
const MINUTE_MS = 60_000

/** สรุป SLA ของหน้า "SLA วันนี้" ณ เวลา now (กรองตามระดับสัญญาได้) */
export const getSlaSummary = async (db: Db, now: Date, query: SummaryQuery = {}) => {
  const since = new Date(now.getTime() - WINDOW_DAYS * 24 * 60 * MINUTE_MS).toISOString()
  const conditions: (SQL | undefined)[] = [
    or(gte(tickets.reportedAt, since), ne(tickets.status, 'resolved')),
    query.tier ? eq(contracts.tier, query.tier) : undefined
  ]

  // กฎแจ้งเตือนเรียงตามลำดับที่ใส่ (rowid) เพราะลำดับมีความหมายต่อผู้ใช้
  const [rows, holidaySet, queue, rules] = await Promise.all([
    db
      .select({ ticket: tickets, tier: contracts.tier, customer: customers })
      .from(tickets)
      .innerJoin(contracts, eq(tickets.contractId, contracts.id))
      .innerJoin(customers, eq(tickets.customerId, customers.id))
      .where(and(...conditions)),
    loadHolidays(db),
    listTickets(db, now, query.tier ? { tier: query.tier } : {}),
    db
      .select()
      .from(alertRules)
      .orderBy(sql`rowid`)
  ])

  const open = rows.filter(({ ticket }) => ticket.status !== 'resolved')
  const states = open.map((row) => ({
    row,
    sla: calcSla(row.ticket, row.tier, now, holidaySet)
  }))

  const breached = states.filter(({ sla }) => sla.state === 'breach')
  // เหลือไม่เกิน 1 ชม. ตามเวลาที่เหลือของ Engine (Premium นาฬิกา Standard/Basic เวลาทำการ)
  // ใช้ค่าเดียวกับแถบ SLA ในรายการ เพื่อให้ตัวเลขบนการ์ดตรงกับสิ่งที่ผู้ใช้เห็นในตาราง
  const dueSoon = states.filter(
    ({ sla }) =>
      sla.state !== 'paused' && sla.remainingMinutes > 0 && sla.remainingMinutes <= WARNING_MINUTES
  )

  const recent = rows.filter(({ ticket }) => ticket.reportedAt >= since)
  const missed = recent.filter(({ ticket, tier }) => !metSla(ticket, tier, now, holidaySet))
  const missedByCustomer = new Map<string, { customerName: string; count: number }>()
  for (const { customer } of missed) {
    const entry = missedByCustomer.get(customer.id) ?? { customerName: customer.name, count: 0 }
    entry.count += 1
    missedByCustomer.set(customer.id, entry)
  }

  return {
    asOf: now.toISOString(),
    compliance: {
      percent: recent.length
        ? Math.round(((recent.length - missed.length) / recent.length) * 100)
        : null,
      target: COMPLIANCE_TARGET_PERCENT,
      total: recent.length,
      met: recent.length - missed.length
    },
    breachNow: {
      count: breached.length,
      maxOverdueMinutes: breached.reduce((max, { sla }) => Math.max(max, -sla.remainingMinutes), 0)
    },
    riskWithinHour: {
      count: dueSoon.length,
      unassigned: dueSoon.filter(({ row }) => !row.ticket.engineerId).length
    },
    paused: { count: states.filter(({ sla }) => sla.state === 'paused').length },
    attention: queue.filter((item) => item.sla.state === 'breach' || item.sla.state === 'risk'),
    breachByCustomer: [...missedByCustomer.entries()]
      .map(([customerId, value]) => ({ customerId, ...value }))
      .sort((a, b) => b.count - a.count || a.customerName.localeCompare(b.customerName, 'th')),
    tiers: tierTable(),
    alertRules: rules
  }
}

export const setAlertRuleEnabled = async (db: Db, id: string, enabled: boolean) => {
  const [rule] = await db
    .update(alertRules)
    .set({ enabled })
    .where(eq(alertRules.id, id))
    .returning()
  if (!rule) throw notFound(`ไม่พบกฎแจ้งเตือน ${id} รีเฟรชหน้าแล้วเลือกกฎที่มีอยู่`)
  return rule
}
