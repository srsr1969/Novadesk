export type DurationMode = 'clock' | 'business'

const CLOCK_DAY = 24 * 60
const BUSINESS_DAY = 9 * 60

/**
 * ข้อความระยะเวลาไม่เกิน 2 หน่วย (design.md ข้อ 5) ใช้ค่าสัมบูรณ์
 * clock: "1 ชม. 15 นาที", "1 วัน 2 ชม."
 * business: "2 ชม. ทำการ", "1 วันทำการ 2 ชม." (1 วันทำการ = 540 นาที)
 */
export const formatDuration = (minutes: number, mode: DurationMode): string => {
  const total = Math.round(Math.abs(minutes))
  const dayLength = mode === 'business' ? BUSINESS_DAY : CLOCK_DAY
  const days = Math.floor(total / dayLength)
  const hours = Math.floor((total % dayLength) / 60)
  const mins = total % 60

  const units: Array<[number, string]> = [
    [days, mode === 'business' ? 'วันทำการ' : 'วัน'],
    [hours, 'ชม.'],
    [mins, 'นาที']
  ]
  const shown = units.filter(([value]) => value > 0).slice(0, 2)
  if (shown.length === 0) return '0 นาที'

  const text = shown.map(([value, unit]) => `${value} ${unit}`).join(' ')
  // ชั่วโมงในโหมดทำการที่ไม่มีหน่วยวัน ต้องบอกว่านับเฉพาะเวลาทำการ
  return mode === 'business' && days === 0 && hours > 0 ? `${text} ทำการ` : text
}
