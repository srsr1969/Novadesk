// วันที่ตามเวลาประเทศไทย (UTC+7) สำหรับเทียบวันสัญญาและแสดงในข้อความ Error

const BANGKOK_OFFSET_MS = 7 * 60 * 60 * 1000

/** วันที่ปัจจุบันตามเวลาไทยในรูป YYYY-MM-DD */
export const bangkokDate = (now: Date) =>
  new Date(now.getTime() + BANGKOK_OFFSET_MS).toISOString().slice(0, 10)
