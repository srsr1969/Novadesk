import { beforeEach, describe, expect, it } from 'vitest'
import { createApp } from '../../app'
import { createTestDb, seedBasic } from '../../db/test-utils'

type DispatchItem = { id: number; ticketCode: string; engineerId: string; status: string }

describe('GET /api/dispatches', () => {
  let app: ReturnType<typeof createApp>

  const post = (code: string, engineerId: string) =>
    app.request(`/api/tickets/${code}/dispatches`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ engineerId })
    })

  beforeEach(async () => {
    const db = createTestDb()
    await seedBasic(db)
    app = createApp({ db })
  })

  it('ยังไม่มีการส่งช่าง ได้รายการว่าง', async () => {
    const res = await app.request('/api/dispatches')

    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ items: [], total: 0 })
  })

  it('คืนการส่งช่างทั้งหมด ใหม่สุดก่อน ในรูปแบบเดียวกับ POST', async () => {
    await post('ND-2042', 'eng-somchai')
    await post('ND-2040', 'eng-sukanya')

    const res = await app.request('/api/dispatches')

    expect(res.status).toBe(200)
    const body = (await res.json()) as { items: DispatchItem[]; total: number }
    expect(body.total).toBe(2)
    expect(body.items.map((i) => [i.id, i.ticketCode, i.engineerId])).toEqual([
      [2, 'ND-2040', 'eng-sukanya'],
      [1, 'ND-2042', 'eng-somchai']
    ])
    expect(body.items[0]).toMatchObject({
      status: 'assigned',
      engineerName: expect.any(String),
      etaMinutes: expect.any(Number),
      enRouteAt: null,
      onsiteAt: null,
      doneAt: null
    })
  })
})
