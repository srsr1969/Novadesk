import { z } from 'zod'
import { CONTRACT_TIERS, TICKET_CHANNELS, TICKET_STATUSES } from '../../db/schema'

export const ticketCodeParam = z.object({
  code: z.string().regex(/^ND-\d+$/, 'เลข Ticket ต้องอยู่ในรูปแบบ ND-1234')
})

export const createTicketInput = z.object({
  customerId: z.string({ error: 'ต้องเลือกลูกค้า' }).min(1, 'ต้องเลือกลูกค้า'),
  contractId: z.string({ error: 'ต้องเลือกสัญญา' }).min(1, 'ต้องเลือกสัญญา'),
  siteId: z.string({ error: 'หน้างานต้องเป็นข้อความ' }).min(1, 'หน้างานต้องไม่ว่าง').optional(),
  title: z
    .string({ error: 'ต้องระบุเรื่อง' })
    .trim()
    .min(1, 'ต้องระบุเรื่อง')
    .max(200, 'เรื่องยาวเกิน 200 ตัวอักษร'),
  description: z
    .string({ error: 'รายละเอียดต้องเป็นข้อความ' })
    .max(5000, 'รายละเอียดยาวเกิน 5000 ตัวอักษร')
    .optional(),
  priority: z
    .number({ error: 'ต้องเลือกระดับความสำคัญ (1 ถึง 4)' })
    .int('ระดับความสำคัญต้องเป็นจำนวนเต็ม 1 ถึง 4')
    .min(1, 'ระดับความสำคัญต้องเป็น 1 ถึง 4')
    .max(4, 'ระดับความสำคัญต้องเป็น 1 ถึง 4'),
  channel: z.enum(TICKET_CHANNELS, { error: 'ต้องเลือกช่องทางแจ้ง (โทรศัพท์ อีเมล LINE หรือพอร์ทัลลูกค้า)' }),
  requiresOnsite: z.boolean({ error: 'ต้องไปหน้างานต้องเป็น true หรือ false' }).default(false)
})

export type CreateTicketInput = z.infer<typeof createTicketInput>

// ค่าว่างใน Query String (เช่น ?tier=) ถือว่าไม่ได้ระบุ
const emptyAsUndefined = (value: unknown) => (value === '' ? undefined : value)

export const listTicketsQuery = z.object({
  q: z.preprocess(emptyAsUndefined, z.string().trim().max(100, 'คำค้นยาวเกิน 100 ตัวอักษร').optional()),
  status: z.preprocess(emptyAsUndefined, z.enum(TICKET_STATUSES).optional()),
  tier: z.preprocess(emptyAsUndefined, z.enum(CONTRACT_TIERS).optional()),
  customerId: z.preprocess(emptyAsUndefined, z.string().min(1).optional())
})

export type ListTicketsQuery = z.infer<typeof listTicketsQuery>
