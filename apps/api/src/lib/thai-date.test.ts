import { describe, expect, it } from 'vitest'
import { bangkokDate } from './thai-date'

describe('bangkokDate', () => {
  it('ก่อน 17:00 UTC ยังเป็นวันเดิมตามเวลาไทย', () => {
    expect(bangkokDate(new Date('2026-12-03T16:59:59.000Z'))).toBe('2026-12-03')
  })

  it('ตั้งแต่ 17:00 UTC เป็นวันถัดไปตามเวลาไทย', () => {
    expect(bangkokDate(new Date('2026-12-03T17:00:00.000Z'))).toBe('2026-12-04')
  })

  it('ข้ามสิ้นปีและเดือนได้ถูกต้อง', () => {
    expect(bangkokDate(new Date('2026-12-31T18:00:00.000Z'))).toBe('2027-01-01')
  })
})
