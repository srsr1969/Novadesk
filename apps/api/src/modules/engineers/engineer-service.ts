import { asc, eq } from 'drizzle-orm'
import type { Db } from '../../db/client'
import { engineers, sites } from '../../db/schema'
import { notFound } from '../../lib/errors'

/** ช่างทั้งหมด เรียงตามรหัส พร้อมหน้างานที่กำลังไปหรืออยู่ (ถ้ามี) */
export const listEngineers = async (db: Db) => {
  const rows = await db
    .select({ engineer: engineers, site: sites })
    .from(engineers)
    .leftJoin(sites, eq(engineers.currentSiteId, sites.id))
    .orderBy(asc(engineers.id))
  return rows.map((row) => ({
    ...row.engineer,
    currentSite: row.site ? { id: row.site.id, name: row.site.name } : null
  }))
}

export const getEngineer = async (db: Db, id: string) => {
  const [row] = await db
    .select({ engineer: engineers, site: sites })
    .from(engineers)
    .leftJoin(sites, eq(engineers.currentSiteId, sites.id))
    .where(eq(engineers.id, id))
  if (!row) throw notFound(`ไม่พบช่างรหัส ${id} ตรวจรหัสช่างอีกครั้ง`)
  return {
    ...row.engineer,
    currentSite: row.site ? { id: row.site.id, name: row.site.name } : null
  }
}
