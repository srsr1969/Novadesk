import { sql } from 'drizzle-orm'
import type { Db } from '../../db/client'
import { tickets } from '../../db/schema'

const PREFIX = 'ND-'

/**
 * หาเลข Ticket ถัดไปจากเลขสูงสุดในระบบ เช่น ND-2044 → ND-2045
 * เทียบเป็นตัวเลข ไม่ใช่ข้อความ เพื่อให้ ND-999 → ND-1000 ถูกต้อง
 */
export const nextTicketCode = async (db: Db) => {
  const [row] = await db
    .select({
      max: sql<number | null>`max(cast(substr(${tickets.code}, ${PREFIX.length + 1}) as integer))`
    })
    .from(tickets)
  return `${PREFIX}${(row?.max ?? 0) + 1}`
}
