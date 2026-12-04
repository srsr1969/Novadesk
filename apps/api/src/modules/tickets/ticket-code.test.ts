import { describe, expect, it } from 'vitest'
import type { Db } from '../../db/client'
import { seedReference } from '../../db/seed'
import { tickets } from '../../db/schema'
import { createTestDb, TEST_NOW } from '../../db/test-utils'
import { nextTicketCode } from './ticket-code'
import { createTicket } from './ticket-service'

const dbWithCodes = async (numbers: number[]): Promise<Db> => {
  const db = createTestDb()
  await seedReference(db)
  await db.insert(tickets).values(
    numbers.map((n) => ({
      code: `ND-${n}`,
      customerId: 'cus-vejthara',
      contractId: 'ma-2569-014',
      title: `t${n}`,
      priority: 3,
      reportedAt: TEST_NOW.toISOString()
    }))
  )
  return db
}

describe('nextTicketCode', () => {
  it('ND-1 ถึง ND-1000 ได้ ND-1001 (docs/issues/001)', async () => {
    const db = await dbWithCodes(Array.from({ length: 1000 }, (_, i) => i + 1))
    expect(await nextTicketCode(db)).toBe('ND-1001')
  })

  it('createTicket หลังมี ND-1 ถึง ND-1000 บันทึกสำเร็จเป็น ND-1001 (docs/issues/001)', async () => {
    const db = await dbWithCodes(Array.from({ length: 1000 }, (_, i) => i + 1))

    const created = await createTicket(
      db,
      {
        customerId: 'cus-vejthara',
        contractId: 'ma-2569-014',
        title: 'เครื่องพิมพ์ห้องจ่ายยาไม่พิมพ์',
        priority: 3,
        channel: 'phone',
        requiresOnsite: false
      },
      TEST_NOW
    )

    expect(created.code).toBe('ND-1001')
    expect(await db.select().from(tickets)).toHaveLength(1001)
  })

  it('ข้ามหลัก:ND-99 → ND-100 และ ND-999 → ND-1000', async () => {
    expect(await nextTicketCode(await dbWithCodes([98, 99]))).toBe('ND-100')
    expect(await nextTicketCode(await dbWithCodes([998, 999]))).toBe('ND-1000')
  })

  it('ใช้เลขสูงสุด ไม่ขึ้นกับลำดับที่บันทึก', async () => {
    expect(await nextTicketCode(await dbWithCodes([1000, 2, 999]))).toBe('ND-1001')
  })
})
