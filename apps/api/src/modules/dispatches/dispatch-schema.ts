import { z } from 'zod'
import { DISPATCH_STATUSES } from '../../db/schema'

export const dispatchIdParam = z.object({
  id: z.coerce
    .number({ error: 'รหัสการส่งช่างต้องเป็นจำนวนเต็มบวก' })
    .int('รหัสการส่งช่างต้องเป็นจำนวนเต็มบวก')
    .positive('รหัสการส่งช่างต้องเป็นจำนวนเต็มบวก')
})

export const createDispatchInput = z.object({
  engineerId: z.string({ error: 'ต้องเลือกช่าง' }).min(1, 'ต้องเลือกช่าง')
})

export const updateDispatchInput = z.object({
  status: z.enum(DISPATCH_STATUSES, {
    error: 'สถานะต้องเป็น assigned, en_route, onsite หรือ done'
  })
})

export type CreateDispatchInput = z.infer<typeof createDispatchInput>
export type UpdateDispatchInput = z.infer<typeof updateDispatchInput>
