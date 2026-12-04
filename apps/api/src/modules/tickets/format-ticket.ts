// ตัวช่วยจัดรูปแบบข้อมูล Ticket สำหรับแสดงผล (ย้ายมาจาก legacy/ticket-utils.ts)
// พฤติกรรมต้องเหมือนโค้ดเดิมทุกประการ ดู legacy/ticket-utils.test.ts (กรณี "พฤติกรรมเดิม")

import type { contracts, customers, engineers, tickets } from '../../db/schema'
import { calcSla } from '../../legacy/sla'

export const THAI_MONTHS = [
  'ม.ค.',
  'ก.พ.',
  'มี.ค.',
  'เม.ย.',
  'พ.ค.',
  'มิ.ย.',
  'ก.ค.',
  'ส.ค.',
  'ก.ย.',
  'ต.ค.',
  'พ.ย.',
  'ธ.ค.'
] as const

const BANGKOK_OFFSET_MS = 7 * 60 * 60 * 1000
const BUDDHIST_ERA_OFFSET = 543

// ค่าที่ไม่รู้จักคืนกลับตรง ๆ (ข้อมูลเดิมอาจมีสถานะนอกรายการ)
export function statusLabel<T>(status: T): string | T {
  const key: unknown = status
  switch (key) {
    case 'new':
      return 'ใหม่'
    case 'acknowledged':
      return 'ตอบรับแล้ว'
    case 'in_progress':
      return 'กำลังแก้ไข'
    case 'en_route':
      return 'ช่างกำลังเดินทาง'
    case 'waiting_customer':
      return 'รอลูกค้า'
    case 'resolved':
      return 'แก้ไขแล้ว'
    default:
      return status
  }
}

// เทียบแบบ == เหมือนเดิม จึงรับตัวเลขที่เป็นข้อความได้
export function priorityLabel(priority: unknown): string {
  if (priority == 1) return 'P1 วิกฤต'
  if (priority == 2) return 'P2 สูง'
  if (priority == 3) return 'P3 ปานกลาง'
  if (priority == 4) return 'P4 คำขอบริการ'
  return `P${String(priority)}`
}

export function tierLabel<T>(tier: T): string | T {
  const key: unknown = tier
  if (key == 'premium') return 'Premium'
  if (key == 'standard') return 'Standard'
  if (key == 'basic') return 'Basic'
  return tier
}

const toBangkokClock = (date: Date) => new Date(date.getTime() + BANGKOK_OFFSET_MS)

const pad2 = (n: number) => (n < 10 ? '0' + n : '' + n)

// สตริงวันที่ล้วน (YYYY-MM-DD ยาว 10 ตัว) ถือเป็นเวลาไทย ส่วนค่าอื่นให้ Date อ่านเอง
const parseDateInput = (value: unknown): Date => {
  if (typeof value == 'string' && value.length == 10) return new Date(value + 'T00:00:00+07:00')
  return new Date(value as string | number | Date)
}

// วันที่แบบไทย เช่น 30 ก.ย. 2569 (เวลาประเทศไทย UTC+7)
export function formatThaiDate(value: unknown): string {
  if (!value) return ''
  const th = toBangkokClock(parseDateInput(value))
  return `${th.getUTCDate()} ${THAI_MONTHS[th.getUTCMonth()]} ${th.getUTCFullYear() + BUDDHIST_ERA_OFFSET}`
}

// เวลาแบบไทย เช่น 12:45
export function formatThaiTime(value: unknown): string {
  if (!value) return ''
  const th = toBangkokClock(new Date(value as string | number | Date))
  return pad2(th.getUTCHours()) + ':' + pad2(th.getUTCMinutes())
}

type Ticket = typeof tickets.$inferSelect
type Customer = typeof customers.$inferSelect
type Contract = typeof contracts.$inferSelect
type Engineer = typeof engineers.$inferSelect

// แถวจาก Query แบบ Join (engineer เป็น null เมื่อยังไม่ส่งช่าง)
export type TicketJoinRow = {
  ticket: Ticket
  customer: Pick<Customer, 'id' | 'name'>
  contract: Pick<Contract, 'id' | 'number' | 'tier'>
  engineer: Pick<Engineer, 'id' | 'name' | 'initials'> | null
}

export type TicketSla = ReturnType<typeof calcSla>

export type TicketRow = {
  id: Ticket['id']
  code: Ticket['code']
  title: Ticket['title']
  priority: Ticket['priority']
  priorityLabel: string
  status: Ticket['status']
  statusLabel: string
  requiresOnsite: boolean
  reportedAt: Ticket['reportedAt']
  reportedAtText: string
  customer: Pick<Customer, 'id' | 'name'>
  contract: Pick<Contract, 'id' | 'number' | 'tier'> & { tierLabel: string }
  engineer: Pick<Engineer, 'id' | 'name' | 'initials'> | null
  sla: TicketSla
}

const formatReportedAt = (reportedAt: string) =>
  formatThaiDate(reportedAt) + ' ' + formatThaiTime(reportedAt)

// ช่างที่ id เป็นค่าว่างหรือ 0 ถือว่ายังไม่มีช่าง (เช็คแบบ truthy เหมือนเดิม)
const toEngineerSummary = (engineer: TicketJoinRow['engineer']): TicketRow['engineer'] => {
  if (engineer && engineer.id) {
    return { id: engineer.id, name: engineer.name, initials: engineer.initials }
  }
  return null
}

// ประกอบแถวของรายการ Ticket ให้หน้าเว็บ
// รูปแบบที่สองรับข้อมูลที่ไม่ได้ตรวจชนิดจากผู้เรียกเดิม ข้อมูลไม่ครบจะโยน TypeError เหมือนเดิม
export function toTicketRow(row: TicketJoinRow, now?: Date | string | number): TicketRow
export function toTicketRow(row: unknown, now?: unknown): TicketRow
export function toTicketRow(input: unknown, now?: unknown): TicketRow {
  const row = input as TicketJoinRow
  const t = row.ticket
  const sla = calcSla(t, row.contract.tier, now)
  return {
    id: t.id,
    code: t.code,
    title: t.title,
    priority: t.priority,
    priorityLabel: priorityLabel(t.priority),
    status: t.status,
    statusLabel: statusLabel(t.status),
    requiresOnsite: t.requiresOnsite ? true : false,
    reportedAt: t.reportedAt,
    reportedAtText: formatReportedAt(t.reportedAt),
    customer: { id: row.customer.id, name: row.customer.name },
    contract: {
      id: row.contract.id,
      number: row.contract.number,
      tier: row.contract.tier,
      tierLabel: tierLabel(row.contract.tier)
    },
    engineer: toEngineerSummary(row.engineer),
    sla
  }
}
