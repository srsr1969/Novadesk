import type { Db } from '../../db/client'
import { holidays } from '../../db/schema'

/** วันหยุดทั้งหมดเป็นชุดข้อความ YYYY-MM-DD ใช้กับ SLA ของสัญญา Standard และ Basic */
export const loadHolidays = async (db: Db): Promise<ReadonlySet<string>> => {
  const rows = await db.select({ date: holidays.date }).from(holidays)
  return new Set(rows.map((row) => row.date))
}
