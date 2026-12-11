import { describe, expect, it } from 'vitest'
import { formatDuration } from './sla-format'

describe('formatDuration แบบนาฬิกา (clock)', () => {
  it('0 นาทีแสดง "0 นาที"', () => {
    expect(formatDuration(0, 'clock')).toBe('0 นาที')
  })

  it('น้อยกว่า 1 ชั่วโมงแสดงเป็นนาที', () => {
    expect(formatDuration(6, 'clock')).toBe('6 นาที')
    expect(formatDuration(25, 'clock')).toBe('25 นาที')
    expect(formatDuration(59, 'clock')).toBe('59 นาที')
  })

  it('60 นาทีแสดง "1 ชม." ไม่มีนาทีต่อท้าย', () => {
    expect(formatDuration(60, 'clock')).toBe('1 ชม.')
  })

  it('ชั่วโมงกับนาทีแสดงสองหน่วย', () => {
    expect(formatDuration(75, 'clock')).toBe('1 ชม. 15 นาที')
  })

  it('1,440 นาทีแสดง "1 วัน"', () => {
    expect(formatDuration(1440, 'clock')).toBe('1 วัน')
  })

  it('วันกับชั่วโมงแสดงสองหน่วย', () => {
    // 1,440 + 120 = 1 วัน 2 ชม.
    expect(formatDuration(1560, 'clock')).toBe('1 วัน 2 ชม.')
  })

  it('หลายวันแสดงเป็นวัน', () => {
    expect(formatDuration(2880, 'clock')).toBe('2 วัน')
  })

  it('โหมดนาฬิกา 540 นาทีเป็น 9 ชม. ไม่ใช่วันทำการ', () => {
    expect(formatDuration(540, 'clock')).toBe('9 ชม.')
  })

  it('ใช้ค่าสัมบูรณ์ของจำนวนติดลบ', () => {
    expect(formatDuration(-25, 'clock')).toBe('25 นาที')
    expect(formatDuration(-75, 'clock')).toBe('1 ชม. 15 นาที')
  })

  it('ปัดเศษนาทีเป็นจำนวนเต็มใกล้สุด', () => {
    expect(formatDuration(5.6, 'clock')).toBe('6 นาที')
    expect(formatDuration(5.4, 'clock')).toBe('5 นาที')
    expect(formatDuration(0.4, 'clock')).toBe('0 นาที')
  })
})

describe('formatDuration แบบเวลาทำการ (business)', () => {
  it('0 นาทีแสดง "0 นาที"', () => {
    expect(formatDuration(0, 'business')).toBe('0 นาที')
  })

  it('น้อยกว่า 1 ชั่วโมงแสดงเป็นนาทีโดยไม่เติม "ทำการ"', () => {
    expect(formatDuration(30, 'business')).toBe('30 นาที')
    expect(formatDuration(59, 'business')).toBe('59 นาที')
  })

  it('ชั่วโมงลงท้ายด้วย "ทำการ"', () => {
    expect(formatDuration(60, 'business')).toBe('1 ชม. ทำการ')
    expect(formatDuration(120, 'business')).toBe('2 ชม. ทำการ')
    expect(formatDuration(240, 'business')).toBe('4 ชม. ทำการ')
  })

  it('ชั่วโมงกับนาทีลงท้ายด้วย "ทำการ"', () => {
    expect(formatDuration(75, 'business')).toBe('1 ชม. 15 นาที ทำการ')
  })

  it('540 นาทีทำการเท่ากับ "1 วันทำการ"', () => {
    expect(formatDuration(540, 'business')).toBe('1 วันทำการ')
  })

  it('600 นาทีทำการเท่ากับ "1 วันทำการ 1 ชม."', () => {
    expect(formatDuration(600, 'business')).toBe('1 วันทำการ 1 ชม.')
  })

  it('660 นาทีทำการเท่ากับ "1 วันทำการ 2 ชม."', () => {
    expect(formatDuration(660, 'business')).toBe('1 วันทำการ 2 ชม.')
  })

  it('หลายวันทำการ', () => {
    expect(formatDuration(1080, 'business')).toBe('2 วันทำการ')
    expect(formatDuration(1620, 'business')).toBe('3 วันทำการ')
  })

  it('ใช้ค่าสัมบูรณ์และปัดเศษเช่นเดียวกับโหมดนาฬิกา', () => {
    expect(formatDuration(-120, 'business')).toBe('2 ชม. ทำการ')
    expect(formatDuration(119.6, 'business')).toBe('2 ชม. ทำการ')
  })
})
