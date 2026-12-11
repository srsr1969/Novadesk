import { describe, expect, it } from 'vitest'
import { metSla, type ComplianceTicket } from './sla-compliance'

// ปฏิทิน (เวลาไทย) ธ.ค. 2569: 3=พฤ 4=ศ 7=จ
const th = (day: string, time: string) => new Date(`2026-12-${day}T${time}:00+07:00`)
const iso = (day: string, time: string) => th(day, time).toISOString()
const none: ReadonlySet<string> = new Set()

const make = (overrides: Partial<ComplianceTicket> = {}): ComplianceTicket => ({
  status: 'resolved',
  priority: 2,
  requiresOnsite: false,
  reportedAt: iso('03', '09:00'),
  acknowledgedAt: null,
  onsiteAt: null,
  resolvedAt: null,
  pausedReason: null,
  ...overrides
})

describe('metSla: ทุกขั้นที่เสร็จแล้วต้องไม่เกินกำหนด', () => {
  it('Premium ตอบรับใน 10 นาที แก้เสร็จใน 3 ชม. ทำได้ตาม SLA', () => {
    const ticket = make({
      acknowledgedAt: iso('03', '09:10'),
      resolvedAt: iso('03', '12:00')
    })
    expect(metSla(ticket, 'premium', th('03', '14:00'), none)).toBe(true)
  })

  it('ตอบรับช้า 20 นาที (เกิน 15) ไม่ผ่านแม้แก้เสร็จทันเวลา', () => {
    const ticket = make({
      acknowledgedAt: iso('03', '09:20'),
      resolvedAt: iso('03', '12:00')
    })
    expect(metSla(ticket, 'premium', th('03', '14:00'), none)).toBe(false)
  })

  it('ตอบรับครบพอดีเส้นกำหนดนับว่าทัน', () => {
    const ticket = make({
      acknowledgedAt: iso('03', '09:15'),
      resolvedAt: iso('03', '12:00')
    })
    expect(metSla(ticket, 'premium', th('03', '14:00'), none)).toBe(true)
  })

  it('ขั้นถึงหน้างานของ Ticket ที่ต้องไปหน้างานถูกตรวจด้วย (2 ชม. ของ Premium)', () => {
    const late = make({
      requiresOnsite: true,
      acknowledgedAt: iso('03', '09:05'),
      onsiteAt: iso('03', '11:30'),
      resolvedAt: iso('03', '13:00')
    })
    const onTime = { ...late, onsiteAt: iso('03', '10:30') }
    expect(metSla(late, 'premium', th('03', '14:00'), none)).toBe(false)
    expect(metSla(onTime, 'premium', th('03', '14:00'), none)).toBe(true)
  })

  it('Standard นับเวลาทำการ: แก้เสร็จเช้าวันศุกร์ 09:00 ครบ 1 วันทำการพอดี ทัน แต่ 09:30 ไม่ทัน', () => {
    const base = make({ acknowledgedAt: iso('03', '09:10') })
    expect(
      metSla({ ...base, resolvedAt: iso('04', '09:00') }, 'standard', th('07', '10:00'), none)
    ).toBe(true)
    expect(
      metSla({ ...base, resolvedAt: iso('04', '09:30') }, 'standard', th('07', '10:00'), none)
    ).toBe(false)
  })

  it('P4 ตรวจเฉพาะขั้นแก้ไขเสร็จ 3 วันทำการ ไม่ตรวจตอบรับ', () => {
    const ticket = make({
      priority: 4,
      resolvedAt: iso('07', '12:00'),
      reportedAt: iso('04', '17:00')
    })
    // ศ. 17:00-17:30 = 30 + จ. 08:30-12:00 = 210 รวม 240 < 1,620
    expect(metSla(ticket, 'basic', th('08', '09:00'), none)).toBe(true)
  })
})

describe('metSla: ขั้นที่ยังไม่เสร็จเทียบกับเวลาปัจจุบัน', () => {
  const open = (overrides: Partial<ComplianceTicket> = {}) => make({ status: 'new', ...overrides })

  it('ยังไม่ตอบรับและยังไม่ถึงกำหนด ถือว่ายังทัน', () => {
    expect(metSla(open(), 'premium', th('03', '09:10'), none)).toBe(true)
  })

  it('ยังไม่ตอบรับและเลยกำหนดแล้ว ไม่ผ่าน', () => {
    expect(metSla(open(), 'premium', th('03', '09:16'), none)).toBe(false)
  })

  it('หยุดนับ (รอลูกค้า) ไม่ถูกนับว่าเกินแม้เลยกำหนด', () => {
    const ticket = make({ status: 'waiting_customer', acknowledgedAt: iso('03', '09:05') })
    expect(metSla(ticket, 'premium', th('07', '09:00'), none)).toBe(true)
  })

  it('Ticket ที่ปิดแล้วแต่ไม่มีเวลาของบางขั้น ข้ามขั้นนั้น ไม่ถือว่าเกิน', () => {
    const ticket = make({
      requiresOnsite: true,
      acknowledgedAt: iso('03', '09:05'),
      resolvedAt: iso('03', '10:00')
    })
    expect(metSla(ticket, 'premium', th('07', '09:00'), none)).toBe(true)
  })

  it('Standard: วันหยุดเลื่อนเส้นกำหนด (แจ้ง พฤ. 17:15 เหลือตอบรับ 15 นาที)', () => {
    const ticket = open({ reportedAt: iso('03', '17:15') })
    // ไม่มีวันหยุด: 15 นาทีแรก พฤ. 17:15-17:30 + 15 นาที ศ. 08:30-08:45 เส้นกำหนด ศ. 08:45 จ. 08:40 เลยแล้ว
    expect(metSla(ticket, 'standard', th('07', '08:40'), none)).toBe(false)
    // ศ. 4 ธ.ค. เป็นวันหยุด: เส้นกำหนดเลื่อนเป็น จ. 7 ธ.ค. 08:45 จึงยังทันตอน 08:40
    expect(metSla(ticket, 'standard', th('07', '08:40'), new Set(['2026-12-04']))).toBe(true)
  })
})
