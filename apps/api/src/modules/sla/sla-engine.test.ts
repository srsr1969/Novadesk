import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { calcSla } from './sla-engine'

type Ticket = Parameters<typeof calcSla>[0]

// ปฏิทิน (เวลาไทย UTC+7) ธ.ค. 2569: 3=พฤ 4=ศ 5=ส 6=อา 7=จ 8=อ 9=พ 10=พฤ 11=ศ
// ฐานเวลา "ตอนนี้" = พฤหัสบดี 3 ธ.ค. 2569 14:00 เวลาไทย
const BASE = '2026-12-03T07:00:00.000Z'
const now = new Date(BASE)
const th = (day: string, time: string) => new Date(`2026-12-${day}T${time}:00+07:00`)
const agoIso = (minutes: number) => new Date(now.getTime() - minutes * 60_000).toISOString()
const iso = (day: string, time: string) => th(day, time).toISOString()

// 1 วันทำการ = 540 นาที เป้า 25% ของแต่ละขั้นคือเส้น risk
const make = (overrides: Partial<Ticket> = {}): Ticket => ({
  status: 'in_progress',
  priority: 2,
  requiresOnsite: false,
  reportedAt: BASE,
  acknowledgedAt: null,
  onsiteAt: null,
  pausedReason: null,
  ...overrides
})
// Ticket ที่ตอบรับแล้ว (ขั้นถัดไปคือ resolve) และตั้งให้ต้องไปหน้างานได้
const acked = (reportedAt: string, overrides: Partial<Ticket> = {}) =>
  make({ reportedAt, acknowledgedAt: reportedAt, ...overrides })
const needOnsite = (reportedAt: string, overrides: Partial<Ticket> = {}) =>
  acked(reportedAt, { requiresOnsite: true, ...overrides })

const holidayDec10: ReadonlySet<string> = new Set(['2026-12-10'])

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(now)
})
afterEach(() => {
  vi.useRealTimers()
})

describe('การเลือกขั้นถัดไป', () => {
  it('ยังไม่ตอบรับ ขั้นถัดไปคือตอบรับ แม้ต้องไปหน้างาน', () => {
    const sla = calcSla(make({ requiresOnsite: true, reportedAt: agoIso(5) }), 'premium', now)
    expect(sla.stage).toBe('ack')
    expect(sla.stageName).toBe('ตอบรับ')
  })

  it('ตอบรับแล้วและต้องไปหน้างานแต่ยังไม่ถึง ขั้นถัดไปคือถึงหน้างาน', () => {
    const sla = calcSla(needOnsite(agoIso(30), { status: 'en_route' }), 'premium', now)
    expect(sla.stage).toBe('onsite')
    expect(sla.stageName).toBe('ถึงหน้างาน')
  })

  it('ถึงหน้างานแล้ว ขั้นถัดไปคือแก้ไขเสร็จ', () => {
    const sla = calcSla(needOnsite(agoIso(60), { onsiteAt: agoIso(10) }), 'premium', now)
    expect(sla.stage).toBe('resolve')
    expect(sla.stageName).toBe('แก้ไขเสร็จ')
  })

  it('ไม่ต้องไปหน้างาน ข้ามขั้นถึงหน้างานไปแก้ไขเสร็จ', () => {
    const sla = calcSla(acked(agoIso(30)), 'standard', now)
    expect(sla.stage).toBe('resolve')
  })

  it('สถานะ resolved ไม่มีขั้นถัดไป', () => {
    const sla = calcSla(acked(agoIso(30), { status: 'resolved' }), 'premium', now)
    expect(sla.stage).toBeNull()
  })

  it('สถานะ resolved ไม่หยุดนับและไม่เกิน SLA แม้ผ่านมานาน', () => {
    const sla = calcSla(acked(agoIso(100000), { status: 'resolved' }), 'basic', now)
    expect(sla.stage).toBeNull()
    expect(sla.state).not.toBe('paused')
    expect(sla.state).not.toBe('breach')
  })
})

describe('Premium (นาฬิกา 24 ชม. ทุกวัน)', () => {
  describe('ขั้นตอบรับ 15 นาที', () => {
    it('เหลือ 6 นาทีแสดงข้อความตามรูปแบบและยัง ok', () => {
      const sla = calcSla(make({ reportedAt: agoIso(9) }), 'premium', now)
      expect(sla.label).toBe('ตอบรับ เหลือ 6 นาที')
      expect(sla.target).toBe('SLA 15 นาที')
      expect(sla.state).toBe('ok')
      expect(sla.remainingMinutes).toBe(6)
      expect(sla.usedPercent).toBe(60)
    })

    it.each([
      // [นาทีที่ผ่านไป, นาทีที่เหลือ, state] 25% ของ 15 = 3.75
      [0, 15, 'ok'],
      [11, 4, 'ok'],
      [12, 3, 'risk'],
      [14, 1, 'risk'],
      [15, 0, 'breach'],
      [16, -1, 'breach']
    ])('ผ่านไป %i นาที เหลือ %i นาที สถานะ %s', (elapsed, remaining, state) => {
      const sla = calcSla(make({ reportedAt: agoIso(elapsed) }), 'premium', now)
      expect(sla.remainingMinutes).toBe(remaining)
      expect(sla.state).toBe(state)
    })

    it('เกินเวลาแสดงคำว่าเกิน', () => {
      const sla = calcSla(make({ reportedAt: agoIso(16) }), 'premium', now)
      expect(sla.label).toBe('ตอบรับ เกิน 1 นาที')
    })
  })

  describe('ขั้นถึงหน้างาน 2 ชม.', () => {
    it('เหลือ 25 นาทีเป็น risk และใช้ข้อความตามรูปแบบ', () => {
      const sla = calcSla(needOnsite(agoIso(95)), 'premium', now)
      expect(sla.label).toBe('ถึงหน้างาน เหลือ 25 นาที')
      expect(sla.target).toBe('SLA 2 ชม.')
      expect(sla.state).toBe('risk')
    })

    it.each([
      // 25% ของ 120 = 30 นาที
      [60, 60, 'ok'],
      [89, 31, 'ok'],
      [90, 30, 'risk'],
      [119, 1, 'risk'],
      [120, 0, 'breach'],
      [121, -1, 'breach']
    ])('ผ่านไป %i นาที เหลือ %i นาที สถานะ %s', (elapsed, remaining, state) => {
      const sla = calcSla(needOnsite(agoIso(elapsed)), 'premium', now)
      expect(sla.remainingMinutes).toBe(remaining)
      expect(sla.state).toBe(state)
    })

    it('เกิน 10 นาทีแสดง "ถึงหน้างาน เกิน 10 นาที" และ usedPercent เต็ม 100', () => {
      const sla = calcSla(needOnsite(agoIso(130)), 'premium', now)
      expect(sla.label).toBe('ถึงหน้างาน เกิน 10 นาที')
      expect(sla.state).toBe('breach')
      expect(sla.usedPercent).toBe(100)
    })

    it('ผ่านไปครึ่งเวลา usedPercent เป็น 50', () => {
      const sla = calcSla(needOnsite(agoIso(60)), 'premium', now)
      expect(sla.usedPercent).toBe(50)
    })
  })

  describe('ขั้นแก้ไขเสร็จ 6 ชม.', () => {
    it('เหลือ 5 ชม. ยัง ok พร้อมเป้า "SLA 6 ชม."', () => {
      const sla = calcSla(acked(agoIso(60)), 'premium', now)
      expect(sla.label).toBe('แก้ไขเสร็จ เหลือ 5 ชม.')
      expect(sla.target).toBe('SLA 6 ชม.')
      expect(sla.state).toBe('ok')
    })

    it.each([
      // 25% ของ 360 = 90 นาที
      [269, 91, 'ok'],
      [270, 90, 'risk'],
      [359, 1, 'risk'],
      [360, 0, 'breach'],
      [375, -15, 'breach']
    ])('ผ่านไป %i นาที เหลือ %i นาที สถานะ %s', (elapsed, remaining, state) => {
      const sla = calcSla(acked(agoIso(elapsed)), 'premium', now)
      expect(sla.remainingMinutes).toBe(remaining)
      expect(sla.state).toBe(state)
    })

    it('เกินเกินหนึ่งวันแสดงเป็น "1 วัน 2 ชม." แบบไม่มีคำว่าทำการ', () => {
      // ผ่านไป 1,920 นาที เกิน 1,920 - 360 = 1,560 = 1 วัน 2 ชม.
      const sla = calcSla(acked(agoIso(1920)), 'premium', now)
      expect(sla.label).toBe('แก้ไขเสร็จ เกิน 1 วัน 2 ชม.')
    })
  })

  describe('ไม่หยุดนับตามเวลาปฏิทิน', () => {
    it('ข้ามเที่ยงคืนยังนับต่อ (ศ. 22:00 ถึง ส. 02:00 ผ่านไป 240 นาที)', () => {
      const sla = calcSla(acked(iso('04', '22:00')), 'premium', th('05', '02:00'))
      expect(sla.remainingMinutes).toBe(120)
      expect(sla.label).toBe('แก้ไขเสร็จ เหลือ 2 ชม.')
      expect(sla.state).toBe('ok')
    })

    it('วันเสาร์-อาทิตย์ยังนับ (ส. 23:00 ถึง อา. 02:00 เกินเป้าถึงหน้างาน 1 ชม.)', () => {
      const sla = calcSla(needOnsite(iso('05', '23:00')), 'premium', th('06', '02:00'))
      expect(sla.remainingMinutes).toBe(-60)
      expect(sla.label).toBe('ถึงหน้างาน เกิน 1 ชม.')
      expect(sla.state).toBe('breach')
    })

    it('วันหยุดไม่มีผลกับ Premium (ตอบรับ พฤ. 10 ธ.ค. หยุด ผ่านไป 60 นาที เกิน 45 นาที)', () => {
      const sla = calcSla(
        make({ reportedAt: iso('10', '09:00') }),
        'premium',
        th('10', '10:00'),
        holidayDec10
      )
      expect(sla.label).toBe('ตอบรับ เกิน 45 นาที')
    })

    it('เวลานอกเวลาทำการของ Standard ก็นับสำหรับ Premium (แจ้ง 17:00 ศุกร์ เช็คเช้าจันทร์ เกินแน่นอน)', () => {
      const sla = calcSla(
        make({ reportedAt: iso('04', '17:00') }),
        'premium',
        th('07', '08:40'),
        undefined
      )
      expect(sla.state).toBe('breach')
    })
  })
})

describe('Standard (เวลาทำการ จ.-ศ. 08:30-17:30)', () => {
  describe('ขั้นตอบรับ 30 นาที', () => {
    it('แจ้ง 13:40 เช็ค 14:00 เหลือ 10 นาที ok พร้อมเป้า "SLA 30 นาที"', () => {
      const sla = calcSla(make({ reportedAt: iso('03', '13:40') }), 'standard', now)
      expect(sla.label).toBe('ตอบรับ เหลือ 10 นาที')
      expect(sla.target).toBe('SLA 30 นาที')
      expect(sla.state).toBe('ok')
    })

    it.each([
      // 25% ของ 30 = 7.5 นาที
      ['13:38', 8, 'ok'],
      ['13:37', 7, 'risk'],
      ['13:31', 1, 'risk'],
      ['13:30', 0, 'breach'],
      ['13:20', -10, 'breach']
    ])('แจ้งเวลา %s (เช็ค 14:00) เหลือ %i นาที สถานะ %s', (reported, remaining, state) => {
      const sla = calcSla(make({ reportedAt: iso('03', reported) }), 'standard', now)
      expect(sla.remainingMinutes).toBe(remaining)
      expect(sla.state).toBe(state)
    })

    it('แจ้ง 17:00 ศุกร์ เช็ค 17:20 เหลือ 10 นาที', () => {
      const sla = calcSla(make({ reportedAt: iso('04', '17:00') }), 'standard', th('04', '17:20'))
      expect(sla.remainingMinutes).toBe(10)
      expect(sla.state).toBe('ok')
    })

    it('แจ้ง 17:00 ศุกร์ เช็คเช้าจันทร์ 08:40 นับเพิ่มเฉพาะ 10 นาทีของวันจันทร์ เกิน 10 นาที', () => {
      // ศ. 17:00-17:30 = 30 + จ. 08:30-08:40 = 10 รวม 40 เป้า 30
      const sla = calcSla(make({ reportedAt: iso('04', '17:00') }), 'standard', th('07', '08:40'))
      expect(sla.remainingMinutes).toBe(-10)
      expect(sla.label).toBe('ตอบรับ เกิน 10 นาที')
      expect(sla.state).toBe('breach')
    })

    it('ตลอดเสาร์-อาทิตย์เวลาไม่เดิน ค้างที่ครบ 30 นาทีพอดี (breach เหลือ 0)', () => {
      const sla = calcSla(make({ reportedAt: iso('04', '17:00') }), 'standard', th('06', '12:00'))
      expect(sla.remainingMinutes).toBe(0)
      expect(sla.state).toBe('breach')
    })

    it('แจ้งนอกเวลา (พฤ. 18:00) นับเริ่มจาก 08:30 ถัดไป (ศ. 08:40 เหลือ 20 นาที)', () => {
      const sla = calcSla(make({ reportedAt: iso('03', '18:00') }), 'standard', th('04', '08:40'))
      expect(sla.remainingMinutes).toBe(20)
    })

    it('แจ้งวันเสาร์ 10:00 เช็คจันทร์ 08:45 นับ 15 นาที เหลือ 15 นาที', () => {
      const sla = calcSla(make({ reportedAt: iso('05', '10:00') }), 'standard', th('07', '08:45'))
      expect(sla.remainingMinutes).toBe(15)
      expect(sla.state).toBe('ok')
    })
  })

  describe('ขั้นถึงหน้างาน 4 ชม.ทำการ', () => {
    it('แจ้ง 10:00 เช็ค 12:00 เหลือ 2 ชม. ทำการ ok พร้อมเป้า "SLA 4 ชม. ทำการ" และใช้ไป 50%', () => {
      const sla = calcSla(needOnsite(iso('03', '10:00')), 'standard', th('03', '12:00'))
      expect(sla.label).toBe('ถึงหน้างาน เหลือ 2 ชม. ทำการ')
      expect(sla.target).toBe('SLA 4 ชม. ทำการ')
      expect(sla.state).toBe('ok')
      expect(sla.usedPercent).toBe(50)
    })

    it.each([
      // แจ้ง 09:00 เป้า 240 นาที 25% = 60 นาที
      ['11:59', 61, 'ok'],
      ['12:00', 60, 'risk'],
      ['12:59', 1, 'risk'],
      ['13:00', 0, 'breach'],
      ['13:10', -10, 'breach']
    ])('แจ้ง 09:00 เช็ค %s เหลือ %i นาที สถานะ %s', (checkAt, remaining, state) => {
      const sla = calcSla(needOnsite(iso('03', '09:00')), 'standard', th('03', checkAt))
      expect(sla.remainingMinutes).toBe(remaining)
      expect(sla.state).toBe(state)
    })

    it('เกินแสดง "ถึงหน้างาน เกิน 10 นาที"', () => {
      const sla = calcSla(needOnsite(iso('03', '09:00')), 'standard', th('03', '13:10'))
      expect(sla.label).toBe('ถึงหน้างาน เกิน 10 นาที')
    })

    it('แจ้ง 16:30 ศุกร์ เช็คอาทิตย์ นับเฉพาะ 60 นาทีของวันศุกร์ เหลือ 3 ชม. ทำการ', () => {
      const sla = calcSla(needOnsite(iso('04', '16:30')), 'standard', th('06', '10:00'))
      expect(sla.remainingMinutes).toBe(180)
      expect(sla.label).toBe('ถึงหน้างาน เหลือ 3 ชม. ทำการ')
    })

    it('แจ้ง 16:30 ศุกร์ เช็คจันทร์ 10:30 ใช้ไป 60 + 120 = 180 เหลือ 60 นาที เป็น risk', () => {
      const sla = calcSla(needOnsite(iso('04', '16:30')), 'standard', th('07', '10:30'))
      expect(sla.remainingMinutes).toBe(60)
      expect(sla.state).toBe('risk')
    })
  })

  describe('ขั้นแก้ไขเสร็จ 1 วันทำการ', () => {
    it('เพิ่งแจ้ง เหลือ 1 วันทำการ พร้อมเป้า "SLA 1 วันทำการ"', () => {
      const sla = calcSla(acked(iso('03', '09:00')), 'standard', th('03', '09:00'))
      expect(sla.label).toBe('แก้ไขเสร็จ เหลือ 1 วันทำการ')
      expect(sla.target).toBe('SLA 1 วันทำการ')
      expect(sla.state).toBe('ok')
      expect(sla.usedPercent).toBe(0)
    })

    it.each([
      // แจ้ง พฤ. 09:00 เป้า 540 25% = 135 นาที
      ['15:44', 136, 'ok'],
      ['15:45', 135, 'risk'],
      ['17:29', 31, 'risk'],
      // ปิดทำการ 17:30 ใช้ไป 510 เหลือ 30
      ['17:30', 30, 'risk']
    ])('แจ้ง พฤ. 09:00 เช็ค %s เหลือ %i นาที สถานะ %s', (checkAt, remaining, state) => {
      const sla = calcSla(acked(iso('03', '09:00')), 'standard', th('03', checkAt))
      expect(sla.remainingMinutes).toBe(remaining)
      expect(sla.state).toBe(state)
    })

    it('ใช้ไปครบ 540 นาทีพอดี (เช้าวันศุกร์ 09:00) เป็น breach เหลือ 0', () => {
      // พฤ. 09:00-17:30 = 510 + ศ. 08:30-09:00 = 30 = 540
      const sla = calcSla(acked(iso('03', '09:00')), 'standard', th('04', '09:00'))
      expect(sla.remainingMinutes).toBe(0)
      expect(sla.state).toBe('breach')
    })

    it('เกิน 1 ชม. ทำการเมื่อเช็คศุกร์ 10:00', () => {
      // 510 + 90 = 600 เกิน 60
      const sla = calcSla(acked(iso('03', '09:00')), 'standard', th('04', '10:00'))
      expect(sla.label).toBe('แก้ไขเสร็จ เกิน 1 ชม. ทำการ')
      expect(sla.state).toBe('breach')
    })

    it('วันหยุดคั่นไม่นับ (พ. 16:30 ถึง ศ. 09:30 ข้าม 10 ธ.ค. ใช้ไป 120 เหลือ 7 ชม. ทำการ)', () => {
      const sla = calcSla(acked(iso('09', '16:30')), 'standard', th('11', '09:30'), holidayDec10)
      expect(sla.remainingMinutes).toBe(420)
      expect(sla.label).toBe('แก้ไขเสร็จ เหลือ 7 ชม. ทำการ')
    })

    it('ไม่ส่ง holidays ใช้ชุดว่าง นับวันที่ 10 ธ.ค. เป็นวันทำการ (ใช้ไป 660 เกิน 2 ชม. ทำการ)', () => {
      const sla = calcSla(acked(iso('09', '16:30')), 'standard', th('11', '09:30'))
      expect(sla.remainingMinutes).toBe(-120)
      expect(sla.label).toBe('แก้ไขเสร็จ เกิน 2 ชม. ทำการ')
      expect(sla.state).toBe('breach')
    })
  })
})

describe('Basic (เวลาทำการ จ.-ศ. 08:30-17:30)', () => {
  describe('ขั้นตอบรับ 2 ชม.ทำการ', () => {
    it('เพิ่งแจ้ง เหลือ 2 ชม. ทำการ พร้อมเป้า "SLA 2 ชม. ทำการ"', () => {
      const sla = calcSla(make({ reportedAt: BASE }), 'basic', now)
      expect(sla.label).toBe('ตอบรับ เหลือ 2 ชม. ทำการ')
      expect(sla.target).toBe('SLA 2 ชม. ทำการ')
      expect(sla.state).toBe('ok')
    })

    it.each([
      // แจ้ง 14:00 เป้า 120 นาที 25% = 30 นาที
      ['15:29', 31, 'ok'],
      ['15:30', 30, 'risk'],
      ['15:59', 1, 'risk'],
      ['16:00', 0, 'breach'],
      ['16:15', -15, 'breach']
    ])('แจ้ง 14:00 เช็ค %s เหลือ %i นาที สถานะ %s', (checkAt, remaining, state) => {
      const sla = calcSla(make({ reportedAt: BASE }), 'basic', th('03', checkAt))
      expect(sla.remainingMinutes).toBe(remaining)
      expect(sla.state).toBe(state)
    })

    it('เกิน 15 นาทีแสดง "ตอบรับ เกิน 15 นาที"', () => {
      const sla = calcSla(make({ reportedAt: BASE }), 'basic', th('03', '16:15'))
      expect(sla.label).toBe('ตอบรับ เกิน 15 นาที')
    })

    it('แจ้ง 17:00 ศุกร์ เช็คจันทร์ 09:00 ใช้ไป 30 + 30 = 60 เหลือ 1 ชม. ทำการ', () => {
      const sla = calcSla(make({ reportedAt: iso('04', '17:00') }), 'basic', th('07', '09:00'))
      expect(sla.remainingMinutes).toBe(60)
      expect(sla.label).toBe('ตอบรับ เหลือ 1 ชม. ทำการ')
      expect(sla.state).toBe('ok')
    })
  })

  describe('ขั้นถึงหน้างาน 1 วันทำการ', () => {
    it('แจ้ง พ. 09:00 เช็ค 12:00 เหลือ 6 ชม. ทำการ พร้อมเป้า "SLA 1 วันทำการ"', () => {
      const sla = calcSla(needOnsite(iso('09', '09:00')), 'basic', th('09', '12:00'))
      expect(sla.label).toBe('ถึงหน้างาน เหลือ 6 ชม. ทำการ')
      expect(sla.target).toBe('SLA 1 วันทำการ')
      expect(sla.state).toBe('ok')
    })

    it.each([
      // เป้า 540 25% = 135 นาที
      ['15:44', 136, 'ok'],
      ['15:45', 135, 'risk']
    ])('แจ้ง พ. 09:00 เช็ค %s เหลือ %i นาที สถานะ %s', (checkAt, remaining, state) => {
      const sla = calcSla(needOnsite(iso('09', '09:00')), 'basic', th('09', checkAt))
      expect(sla.remainingMinutes).toBe(remaining)
      expect(sla.state).toBe(state)
    })

    it('เกิน 30 นาทีเมื่อเช็คพฤหัส 09:30 (ใช้ไป 510 + 60 = 570)', () => {
      const sla = calcSla(needOnsite(iso('09', '09:00')), 'basic', th('10', '09:30'))
      expect(sla.label).toBe('ถึงหน้างาน เกิน 30 นาที')
      expect(sla.state).toBe('breach')
    })
  })

  describe('ขั้นแก้ไขเสร็จ 3 วันทำการ', () => {
    const reported = iso('07', '09:00')

    it('เหลือ 2 วันทำการเมื่อผ่านไปหนึ่งวันทำการ พร้อมเป้า "SLA 3 วันทำการ"', () => {
      // จ. 09:00-17:30 = 510 + อ. 08:30-09:00 = 30 รวม 540
      const sla = calcSla(acked(reported), 'basic', th('08', '09:00'))
      expect(sla.label).toBe('แก้ไขเสร็จ เหลือ 2 วันทำการ')
      expect(sla.target).toBe('SLA 3 วันทำการ')
    })

    it('เหลือ 1 วันทำการ 2 ชม.', () => {
      // ใช้ไป 510 + อ. 08:30-16:00 (450) = 960 เหลือ 1,620 - 960 = 660 = 1 วัน 2 ชม.
      const sla = calcSla(acked(reported), 'basic', th('08', '16:00'))
      expect(sla.remainingMinutes).toBe(660)
      expect(sla.label).toBe('แก้ไขเสร็จ เหลือ 1 วันทำการ 2 ชม.')
    })

    it.each([
      // เป้า 1,620 25% = 405 นาที แจ้ง จ. 09:00 ใช้ไป 510 + 540 + (พ. นาทีที่ผ่าน)
      ['11:14', 406, 'ok'],
      ['11:15', 405, 'risk'],
      ['17:30', 30 + 0, 'risk']
    ])('เช็ค พ. %s เหลือ %i นาที สถานะ %s', (checkAt, remaining, state) => {
      // พ. 11:15 -> 510 + 540 + 165 = 1,215 เหลือ 405 ส่วน 17:30 ใช้ 1,590 เหลือ 30
      const sla = calcSla(acked(reported), 'basic', th('09', checkAt))
      expect(sla.remainingMinutes).toBe(remaining)
      expect(sla.state).toBe(state)
    })

    it('ครบ 3 วันทำการที่ พฤ. 09:00 พอดี เป็น breach เหลือ 0', () => {
      // 510 + 540 + 540 = 1,590 ถึง พ. 17:30 อีก 30 นาทีของ พฤ. 08:30-09:00
      const sla = calcSla(acked(reported), 'basic', th('10', '09:00'))
      expect(sla.remainingMinutes).toBe(0)
      expect(sla.state).toBe('breach')
    })

    it('ถ้า พฤ. 10 ธ.ค. เป็นวันหยุด เวลาไม่เดิน เหลือ 30 นาที เป็น risk', () => {
      const sla = calcSla(acked(reported), 'basic', th('10', '09:00'), holidayDec10)
      expect(sla.remainingMinutes).toBe(30)
      expect(sla.state).toBe('risk')
    })
  })
})

describe('คำขอบริการ (P4) ทุกสัญญา', () => {
  it.each(['premium', 'standard', 'basic'] as const)(
    'สัญญา %s มีขั้นแก้ไขเสร็จเท่านั้น เป้า "SLA 3 วันทำการ"',
    (tier) => {
      const sla = calcSla(
        make({ priority: 4, reportedAt: iso('03', '09:00') }),
        tier,
        th('03', '09:00')
      )
      expect(sla.stage).toBe('resolve')
      expect(sla.stageName).toBe('แก้ไขเสร็จ')
      expect(sla.target).toBe('SLA 3 วันทำการ')
      expect(sla.label).toBe('แก้ไขเสร็จ เหลือ 3 วันทำการ')
      expect(sla.remainingMinutes).toBe(1620)
      expect(sla.state).toBe('ok')
    }
  )

  it('P4 ที่ติ๊กต้องไปหน้างานก็ไม่มีขั้นถึงหน้างาน', () => {
    const sla = calcSla(
      make({ priority: 4, requiresOnsite: true, acknowledgedAt: BASE }),
      'standard',
      now
    )
    expect(sla.stage).toBe('resolve')
  })

  it('P4 Premium นับเวลาทำการ ไม่ใช่นาฬิกา (แจ้ง 17:00 ศุกร์ เช็คจันทร์ 09:00 ใช้ไป 60 เหลือ 2 วันทำการ 8 ชม.)', () => {
    // 1,620 - 60 = 1,560 = 2 วัน (1,080) + 480 นาที = 8 ชม.
    const sla = calcSla(
      make({ priority: 4, reportedAt: iso('04', '17:00') }),
      'premium',
      th('07', '09:00')
    )
    expect(sla.remainingMinutes).toBe(1560)
    expect(sla.label).toBe('แก้ไขเสร็จ เหลือ 2 วันทำการ 8 ชม.')
  })

  it('P4 ข้ามวันหยุดของ Premium (แจ้ง พ. 17:00 เช็ค ศ. 08:40 ใช้ไป 30 + 10 = 40)', () => {
    const sla = calcSla(
      make({ priority: 4, reportedAt: iso('09', '17:00') }),
      'premium',
      th('11', '08:40'),
      holidayDec10
    )
    expect(sla.remainingMinutes).toBe(1580)
  })

  it.each([
    // แจ้ง จ. 7 ธ.ค. 08:30 เป้า 1,620 25% = 405 พ. 08:30 + 135 = 10:45
    ['10:44', 406, 'ok'],
    ['10:45', 405, 'risk'],
    ['17:30', 0, 'breach']
  ])('P4 Basic แจ้ง จ. 08:30 เช็ค พ. %s เหลือ %i นาที สถานะ %s', (checkAt, remaining, state) => {
    const sla = calcSla(
      make({ priority: 4, reportedAt: iso('07', '08:30') }),
      'basic',
      th('09', checkAt)
    )
    expect(sla.remainingMinutes).toBe(remaining)
    expect(sla.state).toBe(state)
  })

  it('P4 เกินแล้วแสดงข้อความเกิน', () => {
    // จ. 08:30 -> พฤ. 08:40 = 1,620 + 10 เกิน 10 นาที
    const sla = calcSla(
      make({ priority: 4, reportedAt: iso('07', '08:30') }),
      'standard',
      th('10', '08:40')
    )
    expect(sla.label).toBe('แก้ไขเสร็จ เกิน 10 นาที')
    expect(sla.state).toBe('breach')
  })
})

describe('หยุดนับ (waiting_customer)', () => {
  it('สถานะรอลูกค้าเป็น paused ใช้เหตุผลเป็น target', () => {
    const sla = calcSla(
      acked(agoIso(50), { status: 'waiting_customer', pausedReason: 'รออนุมัติ Downtime' }),
      'standard',
      now
    )
    expect(sla.state).toBe('paused')
    expect(sla.label).toBe('หยุดนับ')
    expect(sla.target).toBe('รออนุมัติ Downtime')
  })

  it('ไม่ระบุเหตุผลใช้ค่าเริ่มต้น "รอลูกค้า"', () => {
    const sla = calcSla(
      acked(agoIso(50), { status: 'waiting_customer', pausedReason: null }),
      'premium',
      now
    )
    expect(sla.state).toBe('paused')
    expect(sla.target).toBe('รอลูกค้า')
  })

  it('หยุดนับแม้เลยเวลาเป้าไปมากแล้ว ไม่เป็น breach', () => {
    const sla = calcSla(acked(agoIso(5000), { status: 'waiting_customer' }), 'premium', now)
    expect(sla.state).toBe('paused')
    expect(sla.label).toBe('หยุดนับ')
  })

  it('ยังระบุขั้นถัดไปของ Ticket ที่หยุดนับ', () => {
    const waitingAck = calcSla(
      make({ status: 'waiting_customer', reportedAt: agoIso(5) }),
      'basic',
      now
    )
    expect(waitingAck.stage).toBe('ack')
    const waitingResolve = calcSla(acked(agoIso(5), { status: 'waiting_customer' }), 'basic', now)
    expect(waitingResolve.stage).toBe('resolve')
  })

  it('ครอบทุกสัญญาให้ผลหยุดนับเหมือนกัน', () => {
    for (const tier of ['premium', 'standard', 'basic'] as const) {
      const sla = calcSla(
        acked(agoIso(10), { status: 'waiting_customer', pausedReason: 'รอเปิดห้อง Server' }),
        tier,
        now
      )
      expect(sla.state).toBe('paused')
      expect(sla.target).toBe('รอเปิดห้อง Server')
    }
  })
})

describe('usedPercent และรูปแบบ now', () => {
  it('ค่า usedPercent ไม่เกิน 100 เมื่อเกินเวลาไปมาก', () => {
    const sla = calcSla(make({ reportedAt: agoIso(10_000) }), 'premium', now)
    expect(sla.usedPercent).toBe(100)
  })

  it('ค่า usedPercent ไม่ต่ำกว่า 0 เมื่อ reportedAt อยู่หลัง now (Premium)', () => {
    const sla = calcSla(make({ reportedAt: agoIso(-30) }), 'premium', now)
    expect(sla.usedPercent).toBe(0)
  })

  it('ค่า usedPercent ไม่ต่ำกว่า 0 เมื่อ reportedAt อยู่หลัง now (Standard เวลาทำการ)', () => {
    const sla = calcSla(make({ reportedAt: iso('03', '15:00') }), 'standard', now)
    expect(sla.usedPercent).toBe(0)
  })

  it('รับ now เป็นข้อความ ISO ได้ผลเท่ากับ Date', () => {
    const ticket = needOnsite(agoIso(95))
    expect(calcSla(ticket, 'premium', BASE)).toEqual(calcSla(ticket, 'premium', now))
  })
})
