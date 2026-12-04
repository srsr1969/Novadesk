import type { CSSProperties } from 'react'
import type { SlaState, TicketListItem } from '../lib/api'

// SLA Fuse: แถบสัดส่วนเวลาที่ใช้ไปของขั้นถัดไป ต้องมีข้อความกำกับเสมอ (design.md หัวข้อ 4)
export const SlaFuse = ({ sla }: { sla: TicketListItem['sla'] }) => (
  <div
    className="fuse"
    data-state={sla.state}
    style={{ '--used': sla.usedPercent } as CSSProperties}
  >
    <div className="fuse-track">
      <div className="fuse-fill" />
    </div>
    <div className="fuse-label">
      <strong>{sla.label}</strong>
      <span>{sla.target}</span>
    </div>
  </div>
)

// เส้นสีซ้ายของแถวตาราง เฉพาะใกล้เกินและเกิน
export const slaRowAccent = (state: SlaState) =>
  state === 'risk'
    ? 'shadow-[inset_3px_0_0_var(--color-sla-risk)]'
    : state === 'breach'
      ? 'shadow-[inset_3px_0_0_var(--color-sla-breach)]'
      : ''
