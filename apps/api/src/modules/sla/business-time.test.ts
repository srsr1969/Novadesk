import { describe, expect, it } from 'vitest'
import { addBusinessMinutes, businessMinutesBetween } from './business-time'

// ปฏิทินที่ใช้ (เวลาไทย UTC+7) ธ.ค. 2569: 3=พฤ 4=ศ 5=ส 6=อา 7=จ 8=อ 9=พ 10=พฤ 11=ศ 14=จ
// เวลาทำการ จ.-ศ. 08:30-17:30 (วันละ 540 นาที)
const th = (day: string, time: string) => new Date(`2026-12-${day}T${time}:00+07:00`)
const none: ReadonlySet<string> = new Set()
const dec10Holiday: ReadonlySet<string> = new Set(['2026-12-10'])

describe('ฐานเวลาอ้างอิงของเทสต์', () => {
  it('พฤหัสบดี 3 ธ.ค. 2569 14:00 เวลาไทย คือ 07:00 UTC', () => {
    expect(th('03', '14:00').toISOString()).toBe('2026-12-03T07:00:00.000Z')
    expect(new Date('2026-12-03T07:00:00.000Z').getUTCDay()).toBe(4)
    expect(
      th('05', '12:00').toLocaleDateString('en-US', { weekday: 'long', timeZone: 'Asia/Bangkok' })
    ).toBe('Saturday')
    expect(
      th('06', '12:00').toLocaleDateString('en-US', { weekday: 'long', timeZone: 'Asia/Bangkok' })
    ).toBe('Sunday')
  })
})

describe('businessMinutesBetween', () => {
  it('นับนาทีภายในวันเดียวกัน', () => {
    // 10:00 ถึง 12:30 = 150
    expect(businessMinutesBetween(th('03', '10:00'), th('03', '12:30'), none)).toBe(150)
  })

  it('เต็มวันทำการ 08:30-17:30 เท่ากับ 540 นาที', () => {
    expect(businessMinutesBetween(th('03', '08:30'), th('03', '17:30'), none)).toBe(540)
  })

  it('ช่วงว่าง (เวลาเดียวกัน) เท่ากับ 0', () => {
    expect(businessMinutesBetween(th('03', '14:00'), th('03', '14:00'), none)).toBe(0)
  })

  it('ข้ามคืนนับเฉพาะเวลาทำการของแต่ละวัน', () => {
    // พฤ 16:30-17:30 = 60, ศ 08:30-09:30 = 60
    expect(businessMinutesBetween(th('03', '16:30'), th('04', '09:30'), none)).toBe(120)
  })

  it('ข้ามเสาร์-อาทิตย์ไม่นับสองวันนั้น', () => {
    // ศ 16:30-17:30 = 60, จ 08:30-09:30 = 60
    expect(businessMinutesBetween(th('04', '16:30'), th('07', '09:30'), none)).toBe(120)
  })

  it('ข้ามหนึ่งสัปดาห์เต็มได้ 5 วันทำการ = 2,700 นาที', () => {
    expect(businessMinutesBetween(th('07', '08:30'), th('14', '08:30'), none)).toBe(2700)
  })

  it('ข้ามวันหยุดกลางสัปดาห์ไม่นับวันหยุดนั้น', () => {
    // พ 16:30-17:30 = 60, พฤ 10 ธ.ค. หยุด = 0, ศ 08:30-09:30 = 60
    expect(businessMinutesBetween(th('09', '16:30'), th('11', '09:30'), dec10Holiday)).toBe(120)
  })

  it('วันเดียวกันนับตามปกติเมื่อไม่ได้อยู่ในชุดวันหยุด', () => {
    // ไม่มีวันหยุด พ 16:30 -> ศ 09:30 = 60 + 540 + 60
    expect(businessMinutesBetween(th('09', '16:30'), th('11', '09:30'), none)).toBe(660)
  })

  it('ช่วงที่อยู่ในวันหยุดทั้งหมดเท่ากับ 0', () => {
    expect(businessMinutesBetween(th('10', '09:00'), th('10', '16:00'), dec10Holiday)).toBe(0)
  })

  it('วันหยุดที่ตรงกับวันจันทร์หลังเสาร์-อาทิตย์ข้ามไปถึงวันอังคาร', () => {
    // ศ 16:30-17:30 = 60, จ 7 ธ.ค. หยุด, อ 08:30-09:30 = 60
    expect(
      businessMinutesBetween(th('04', '16:30'), th('08', '09:30'), new Set(['2026-12-07']))
    ).toBe(120)
  })

  it('เริ่มก่อน 08:30 นับตั้งแต่เปิดทำการ', () => {
    // 07:00 -> 09:30 นับ 08:30-09:30 = 60
    expect(businessMinutesBetween(th('03', '07:00'), th('03', '09:30'), none)).toBe(60)
  })

  it('เริ่มหลัง 17:30 นับตั้งแต่เปิดทำการวันถัดไป', () => {
    // พฤ 18:00 -> ศ 09:30 = 60
    expect(businessMinutesBetween(th('03', '18:00'), th('04', '09:30'), none)).toBe(60)
  })

  it('เริ่มวันเสาร์นับตั้งแต่เช้าวันจันทร์', () => {
    // ส 10:00 -> จ 09:30 = 60
    expect(businessMinutesBetween(th('05', '10:00'), th('07', '09:30'), none)).toBe(60)
  })

  it('ช่วงที่อยู่ในเสาร์-อาทิตย์ทั้งหมดเท่ากับ 0', () => {
    expect(businessMinutesBetween(th('05', '09:00'), th('06', '16:00'), none)).toBe(0)
  })

  it('ช่วงที่อยู่นอกเวลาทำการทั้งหมดของวันธรรมดาเท่ากับ 0', () => {
    expect(businessMinutesBetween(th('03', '17:30'), th('04', '08:30'), none)).toBe(0)
    expect(businessMinutesBetween(th('03', '18:00'), th('03', '23:00'), none)).toBe(0)
  })

  it('เวลาย้อนหลัง (to < from) คืนค่าติดลบแบบสมมาตร', () => {
    expect(businessMinutesBetween(th('03', '12:30'), th('03', '10:00'), none)).toBe(-150)
    expect(businessMinutesBetween(th('07', '09:30'), th('04', '16:30'), none)).toBe(-120)
    expect(businessMinutesBetween(th('11', '09:30'), th('09', '16:30'), dec10Holiday)).toBe(-120)
  })

  it('ตัดสินวันหยุดตามวันที่เวลาไทย ไม่ใช่วันที่ UTC', () => {
    // 2026-12-09T18:00Z = พฤ 10 ธ.ค. 01:00 เวลาไทย (หยุด) ถึง 10:00 เวลาไทย
    const from = new Date('2026-12-09T18:00:00.000Z')
    const to = th('10', '10:00')
    expect(businessMinutesBetween(from, to, dec10Holiday)).toBe(0)
    // ถ้าไม่หยุด นับ 08:30-10:00 = 90
    expect(businessMinutesBetween(from, to, none)).toBe(90)
  })
})

describe('addBusinessMinutes', () => {
  it('บวกภายในวันเดียวกัน', () => {
    expect(addBusinessMinutes(th('03', '14:00'), 60, none)).toEqual(th('03', '15:00'))
  })

  it('บวก 0 นาทีจากเวลาในเวลาทำการได้เวลาเดิม', () => {
    expect(addBusinessMinutes(th('03', '14:00'), 0, none)).toEqual(th('03', '14:00'))
  })

  it('ครบพอดีปิดทำการได้ 17:30 ของวันเดิม', () => {
    // 14:00 + 210 = 17:30
    expect(addBusinessMinutes(th('03', '14:00'), 210, none)).toEqual(th('03', '17:30'))
  })

  it('ข้ามคืนไปต่อวันถัดไป', () => {
    // พฤ 16:30 + 120 = 60 ถึงปิด + 60 ของศ -> ศ 09:30
    expect(addBusinessMinutes(th('03', '16:30'), 120, none)).toEqual(th('04', '09:30'))
  })

  it('ข้ามเสาร์-อาทิตย์', () => {
    // ศ 16:30 + 120 -> จ 09:30
    expect(addBusinessMinutes(th('04', '16:30'), 120, none)).toEqual(th('07', '09:30'))
  })

  it('ข้ามวันหยุดกลางสัปดาห์', () => {
    // พ 16:30 + 120 -> ข้ามพฤ 10 ธ.ค. -> ศ 09:30
    expect(addBusinessMinutes(th('09', '16:30'), 120, dec10Holiday)).toEqual(th('11', '09:30'))
  })

  it('ข้ามวันหยุดวันศุกร์รวมกับเสาร์-อาทิตย์', () => {
    // พฤ 16:30 + 120, ศ 11 ธ.ค. หยุด -> จ 14 ธ.ค. 09:30
    expect(addBusinessMinutes(th('10', '16:30'), 120, new Set(['2026-12-11']))).toEqual(
      th('14', '09:30')
    )
  })

  it('1 วันทำการ (540 นาที) จากบ่ายพฤหัสบดีครบบ่ายวันศุกร์', () => {
    expect(addBusinessMinutes(th('03', '14:00'), 540, none)).toEqual(th('04', '14:00'))
  })

  it('3 วันทำการ (1,620 นาที) จากวันศุกร์ครบวันพุธถัดไป', () => {
    // ศ 10:00 + 540 = จ 10:00, อ 10:00, พ 10:00
    expect(addBusinessMinutes(th('04', '10:00'), 1620, none)).toEqual(th('09', '10:00'))
  })

  it('เริ่มก่อน 08:30 นับจากเวลาเปิดทำการ', () => {
    expect(addBusinessMinutes(th('03', '07:00'), 30, none)).toEqual(th('03', '09:00'))
  })

  it('เริ่มหลัง 17:30 นับจากเปิดทำการวันถัดไป', () => {
    expect(addBusinessMinutes(th('03', '18:00'), 30, none)).toEqual(th('04', '09:00'))
  })

  it('เริ่มวันเสาร์นับจากเช้าวันจันทร์', () => {
    expect(addBusinessMinutes(th('05', '10:00'), 30, none)).toEqual(th('07', '09:00'))
  })

  it('เริ่มวันอาทิตย์นับจากเช้าวันจันทร์', () => {
    expect(addBusinessMinutes(th('06', '10:00'), 30, none)).toEqual(th('07', '09:00'))
  })

  it('เริ่มในวันหยุดนับจากวันทำการถัดไป', () => {
    expect(addBusinessMinutes(th('10', '10:00'), 30, dec10Holiday)).toEqual(th('11', '09:00'))
  })

  it('ผลลัพธ์สอดคล้องกับ businessMinutesBetween', () => {
    const from = th('03', '14:00')
    for (const minutes of [1, 90, 210, 211, 540, 1000, 2700]) {
      const due = addBusinessMinutes(from, minutes, dec10Holiday)
      expect(businessMinutesBetween(from, due, dec10Holiday)).toBe(minutes)
    }
  })
})
