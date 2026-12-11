// เวลาทำการของสัญญา Standard และ Basic: จันทร์-ศุกร์ 08:30-17:30 เวลาไทย (UTC+7 ไม่มี DST)
// ไม่นับวันหยุดใน holidays (ข้อความ YYYY-MM-DD ตามวันที่เวลาไทย)

const MINUTE_MS = 60_000
const DAY_MS = 24 * 60 * MINUTE_MS
const BANGKOK_OFFSET_MS = 7 * 60 * MINUTE_MS
const OPEN_MS = (8 * 60 + 30) * MINUTE_MS
const CLOSE_MS = (17 * 60 + 30) * MINUTE_MS
const MAX_SEARCH_DAYS = 3650

/** จำนวนนาทีทำการใน 1 วัน */
export const BUSINESS_DAY_MINUTES = (CLOSE_MS - OPEN_MS) / MINUTE_MS

/** เวลาไทยเป็นมิลลิวินาทีนับจาก epoch (ใช้เป็นเวลา UTC ปลอมเพื่ออ่านวันที่ไทย) */
const toLocal = (date: Date) => date.getTime() + BANGKOK_OFFSET_MS
const fromLocal = (localMs: number) => new Date(localMs - BANGKOK_OFFSET_MS)

const dayIndex = (localMs: number) => Math.floor(localMs / DAY_MS)

const isBusinessDay = (day: number, holidays: ReadonlySet<string>) => {
  const date = new Date(day * DAY_MS)
  const weekday = date.getUTCDay()
  if (weekday === 0 || weekday === 6) return false
  return !holidays.has(date.toISOString().slice(0, 10))
}

/** นาทีทำการระหว่าง from ถึง to ถ้า to อยู่ก่อน from คืนค่าติดลบ */
export const businessMinutesBetween = (
  from: Date,
  to: Date,
  holidays: ReadonlySet<string>
): number => {
  if (to.getTime() < from.getTime()) return -businessMinutesBetween(to, from, holidays)

  const start = toLocal(from)
  const end = toLocal(to)
  let total = 0
  for (let day = dayIndex(start); day <= dayIndex(end); day++) {
    if (!isBusinessDay(day, holidays)) continue
    const open = Math.max(day * DAY_MS + OPEN_MS, start)
    const close = Math.min(day * DAY_MS + CLOSE_MS, end)
    if (close > open) total += (close - open) / MINUTE_MS
  }
  return total
}

/**
 * เวลาที่ครบเมื่อบวก minutes นาทีทำการจาก from
 * ถ้า from อยู่นอกเวลาทำการ จะเริ่มนับจากเวลาเปิดทำการถัดไป
 */
export const addBusinessMinutes = (
  from: Date,
  minutes: number,
  holidays: ReadonlySet<string>
): Date => {
  if (minutes < 0) throw new RangeError('minutes ต้องไม่ติดลบ')

  let remaining = minutes
  let cursor = toLocal(from)
  const firstDay = dayIndex(cursor)
  for (let day = firstDay; day < firstDay + MAX_SEARCH_DAYS; day++) {
    if (isBusinessDay(day, holidays)) {
      const start = Math.max(cursor, day * DAY_MS + OPEN_MS)
      const close = day * DAY_MS + CLOSE_MS
      if (start < close) {
        const available = (close - start) / MINUTE_MS
        if (remaining <= available) return fromLocal(start + remaining * MINUTE_MS)
        remaining -= available
      }
    }
    cursor = (day + 1) * DAY_MS
  }
  throw new RangeError('หาเวลาครบกำหนดไม่เจอภายใน 10 ปี ตรวจรายการวันหยุด')
}
