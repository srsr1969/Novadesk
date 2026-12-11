import { z } from 'zod'
import { CONTRACT_TIERS } from '../../db/schema'

export const summaryQuery = z.object({
  tier: z.enum(CONTRACT_TIERS, { error: 'ระดับสัญญาต้องเป็น premium, standard หรือ basic' }).optional()
})

export const alertRuleIdParam = z.object({
  id: z.string().min(1, 'ต้องระบุรหัสกฎแจ้งเตือน')
})

export const updateAlertRuleInput = z.object({
  enabled: z.boolean({ error: 'enabled ต้องเป็น true หรือ false' })
})

export type SummaryQuery = z.infer<typeof summaryQuery>
