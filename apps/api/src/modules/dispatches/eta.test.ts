import { describe, expect, it } from 'vitest'
import { calcEtaMinutes, haversineKm } from './eta'

// พิกัดจริงจากสเปก docs/specs/dispatch.md หัวข้อ 4
const OPD = { lat: 13.7645, lng: 100.5312 }
const ADMIN = { lat: 13.7652, lng: 100.5321 }
const SUKANYA = { lat: 13.721, lng: 100.529 }

describe('haversineKm', () => {
  it('ตัวอย่าง 1: สุกัญญา -> อาคารผู้ป่วยนอก ได้ประมาณ 4.8428 กม.', () => {
    expect(haversineKm(SUKANYA.lat, SUKANYA.lng, OPD.lat, OPD.lng)).toBeCloseTo(4.8428, 3)
  })

  it('ตัวอย่าง 2: อาคารผู้ป่วยนอก -> อาคารอำนวยการ ได้ประมาณ 0.1245 กม.', () => {
    expect(haversineKm(OPD.lat, OPD.lng, ADMIN.lat, ADMIN.lng)).toBeCloseTo(0.1245, 3)
  })

  it('จุดเดียวกันได้ระยะ 0', () => {
    expect(haversineKm(OPD.lat, OPD.lng, OPD.lat, OPD.lng)).toBe(0)
  })

  it('สลับต้นทางปลายทางแล้วได้ระยะเท่ากัน (สมมาตร)', () => {
    const ab = haversineKm(SUKANYA.lat, SUKANYA.lng, ADMIN.lat, ADMIN.lng)
    const ba = haversineKm(ADMIN.lat, ADMIN.lng, SUKANYA.lat, SUKANYA.lng)

    expect(ab).toBeCloseTo(ba, 10)
  })

  it('ไม่ปัดระยะทาง คืนค่าทศนิยมเต็ม (ปัดตอนแสดงผลเท่านั้น)', () => {
    const km = haversineKm(SUKANYA.lat, SUKANYA.lng, OPD.lat, OPD.lng)

    expect(km).not.toBe(Math.round(km * 100) / 100)
  })
})

describe('calcEtaMinutes', () => {
  describe('AC-2 ตัวอย่างจากสเปก', () => {
    it('ตัวอย่าง 1: ช่างว่าง ระยะ 4.8428 กม. = เดินทาง 10 + เตรียมตัว 10 = 20 นาที', () => {
      expect(calcEtaMinutes({ distanceKm: 4.8428126927114175, engineerStatus: 'available' })).toBe(
        20
      )
    })

    it('ตัวอย่าง 2: ช่าง en_route ระยะ 0.1245 กม. = เดินทาง 1 + เตรียมตัว 40 = 41 นาที', () => {
      expect(calcEtaMinutes({ distanceKm: 0.12452552982251464, engineerStatus: 'en_route' })).toBe(
        41
      )
    })
  })

  describe('เวลาเตรียมตัวตามสถานะช่าง', () => {
    it('available เตรียมตัว 10 นาที', () => {
      expect(calcEtaMinutes({ distanceKm: 0, engineerStatus: 'available' })).toBe(10)
    })

    it.each(['busy', 'en_route', 'onsite'] as const)('%s เตรียมตัว 40 นาที', (engineerStatus) => {
      expect(calcEtaMinutes({ distanceKm: 0, engineerStatus })).toBe(40)
    })
  })

  describe('ระยะ 0 กม.', () => {
    it('เวลาเดินทาง 0 นาที เหลือแต่เวลาเตรียมตัว', () => {
      expect(calcEtaMinutes({ distanceKm: 0, engineerStatus: 'available' })).toBe(10)
      expect(calcEtaMinutes({ distanceKm: 0, engineerStatus: 'busy' })).toBe(40)
    })
  })

  describe('ขอบการปัดขึ้นของเวลาเดินทาง', () => {
    it('เวลาเดินทางเป็นจำนวนเต็มพอดีไม่ถูกปัดเพิ่ม: 5 กม. = 10 นาที + เตรียมตัว 10 = 20', () => {
      expect(calcEtaMinutes({ distanceKm: 5, engineerStatus: 'available' })).toBe(20)
    })

    it('2.5 กม. = 5 นาทีพอดี (ช่างว่าง = 15)', () => {
      expect(calcEtaMinutes({ distanceKm: 2.5, engineerStatus: 'available' })).toBe(15)
    })

    it('เกินจำนวนเต็มเพียงนิดเดียวปัดขึ้นเป็นนาทีถัดไป: 5.0001 กม. = 11 นาที (ช่างว่าง = 21)', () => {
      expect(calcEtaMinutes({ distanceKm: 5.0001, engineerStatus: 'available' })).toBe(21)
    })

    it('ระยะสั้นมากแต่มากกว่า 0 ปัดขึ้นเป็น 1 นาที', () => {
      expect(calcEtaMinutes({ distanceKm: 0.0001, engineerStatus: 'available' })).toBe(11)
    })

    it('ใช้ความเร็ว 30 กม./ชม.: 15 กม. = 30 นาที', () => {
      expect(calcEtaMinutes({ distanceKm: 15, engineerStatus: 'busy' })).toBe(70)
    })

    it('คืนค่าเป็นจำนวนเต็มเสมอ', () => {
      expect(Number.isInteger(calcEtaMinutes({ distanceKm: 3.7321, engineerStatus: 'busy' }))).toBe(
        true
      )
    })
  })
})
