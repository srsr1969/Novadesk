import { beforeEach, describe, expect, it } from 'vitest'
import { createApp } from '../../app'
import { createTestDb, seedBasic } from '../../db/test-utils'

describe('GET /api/engineers', () => {
  let app: ReturnType<typeof createApp>

  beforeEach(async () => {
    const db = createTestDb()
    await seedBasic(db)
    app = createApp({ db })
  })

  it('คืนรายการช่างทั้งหมดพร้อมสถานะ ตำแหน่ง และหน้างานที่กำลังไป', async () => {
    const res = await app.request('/api/engineers')

    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.total).toBe(10)
    expect(body.items).toHaveLength(10)
    const wichai = body.items.find((e: { id: string }) => e.id === 'eng-wichai')
    expect(wichai).toMatchObject({
      name: 'วิชัย สายทอง',
      team: 'network',
      status: 'en_route',
      lat: 13.7563,
      lng: 100.5418,
      currentSite: { id: 'site-vejthara-opd', name: 'อาคารผู้ป่วยนอก' }
    })
    const sukanya = body.items.find((e: { id: string }) => e.id === 'eng-sukanya')
    expect(sukanya.currentSite).toBeNull()
  })

  it('เรียงตามรหัสช่างเพื่อให้ผลคงที่', async () => {
    const body = await (await app.request('/api/engineers')).json()
    const ids = body.items.map((e: { id: string }) => e.id)

    expect(ids).toEqual([...ids].sort())
  })
})

describe('GET /api/engineers/:id', () => {
  let app: ReturnType<typeof createApp>

  beforeEach(async () => {
    const db = createTestDb()
    await seedBasic(db)
    app = createApp({ db })
  })

  it('คืนข้อมูลช่างพร้อมหน้างานที่กำลังไป', async () => {
    const res = await app.request('/api/engineers/eng-wichai')

    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.team).toBe('network')
    expect(body.status).toBe('en_route')
    expect(body.currentSite.id).toBe('site-vejthara-opd')
  })

  it('ตอบ 404 เมื่อไม่พบช่าง', async () => {
    const res = await app.request('/api/engineers/eng-unknown')

    expect(res.status).toBe(404)
  })
})
