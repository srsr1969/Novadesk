import type { ContractTier, Ticket } from '../../db/schema'
import { requiredStages, stageDueAt, type SlaStage, type SlaTicket } from './sla-engine'

export type ComplianceTicket = SlaTicket & Pick<Ticket, 'resolvedAt'>

/**
 * Ticket นี้ทำได้ตาม SLA หรือไม่ (ใช้คำนวณอัตราทำได้ตาม SLA 30 วัน)
 * - ขั้นที่เสร็จแล้ว ต้องเสร็จไม่เกินเวลาครบกำหนดของขั้นนั้น
 * - ขั้นที่ยังไม่เสร็จ ต้องยังไม่ถึงเวลาครบกำหนด (ถึงพอดีนับว่าเกิน เหมือนสถานะ breach)
 * - Ticket ที่หยุดนับ (รอลูกค้า) หรือปิดแล้วแต่ไม่มีเวลาของบางขั้น ข้ามขั้นที่ยังไม่มีเวลา
 */
export const metSla = (
  ticket: ComplianceTicket,
  tier: ContractTier,
  now: Date,
  holidays: ReadonlySet<string>
): boolean => {
  const doneAt: Record<SlaStage, string | null> = {
    ack: ticket.acknowledgedAt,
    onsite: ticket.onsiteAt,
    resolve: ticket.resolvedAt
  }
  const skipOpenStages = ticket.status === 'resolved' || ticket.status === 'waiting_customer'

  for (const stage of requiredStages(ticket)) {
    const due = stageDueAt(ticket, tier, stage, holidays)
    const done = doneAt[stage]
    if (done) {
      if (new Date(done).getTime() > due.getTime()) return false
    } else if (!skipOpenStages && now.getTime() >= due.getTime()) {
      return false
    }
  }
  return true
}
