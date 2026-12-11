import { Check } from 'lucide-react'
import { formatTime, type SlaState, type TicketDetail } from '../lib/api'

const STATE_ACCENT: Record<SlaState, string> = {
  ok: 'shadow-[inset_0_3px_0_var(--color-sla-ok)]',
  risk: 'shadow-[inset_0_3px_0_var(--color-sla-risk)]',
  breach: 'shadow-[inset_0_3px_0_var(--color-sla-breach)]',
  paused: 'shadow-[inset_0_3px_0_var(--color-sla-paused)]'
}

const STATE_TEXT: Record<SlaState, string> = {
  ok: 'text-sla-ok',
  risk: 'text-sla-risk',
  breach: 'text-sla-breach',
  paused: 'text-ink-2'
}

type Step = { key: 'reported' | 'ack' | 'onsite' | 'resolve'; name: string }

/** ขั้น SLA: 4 ขั้น Ticket ที่ไม่ต้องไปหน้างาน (หรือ P4) แสดง 3 ขั้น (design.md หัวข้อ 4) */
export const SlaSteps = ({ ticket, loadedAt }: { ticket: TicketDetail; loadedAt: Date }) => {
  const hasOnsite = ticket.requiresOnsite && ticket.priority !== 4
  const steps: Step[] = [
    { key: 'reported', name: 'รับแจ้ง' },
    { key: 'ack', name: 'ตอบรับ' },
    ...(hasOnsite ? [{ key: 'onsite', name: 'ถึงหน้างาน' } as const] : []),
    { key: 'resolve', name: 'แก้ไขเสร็จ' }
  ]
  const doneAt: Record<Step['key'], string | null> = {
    reported: ticket.reportedAt,
    ack: ticket.acknowledgedAt,
    onsite: ticket.onsiteAt,
    resolve: ticket.resolvedAt
  }
  const currentKey = ticket.sla.stage
  // เวลาครบกำหนดของขั้นปัจจุบัน = เวลาที่โหลดข้อมูล + เวลาที่เหลือ (ไม่นับช่วงหยุดนับ)
  const dueText = () => {
    const due = new Date(loadedAt.getTime() + ticket.sla.remainingMinutes * 60_000)
    const remaining = ticket.sla.label.replace(`${ticket.sla.stageName} `, '')
    return `ภายใน ${formatTime(due.toISOString())} ${remaining}`
  }

  return (
    <ol
      aria-label="ขั้น SLA"
      className="mb-6 grid rounded-md border border-line bg-surface"
      style={{ gridTemplateColumns: `repeat(${steps.length}, minmax(0, 1fr))` }}
    >
      {steps.map((step, index) => {
        const time = doneAt[step.key]
        const isCurrent = step.key === currentKey
        const border = index < steps.length - 1 ? 'border-r border-line' : ''
        if (time) {
          return (
            <li key={step.key} className={`${border} px-4 py-3`}>
              <b className="flex items-center gap-1 font-semibold">
                {step.name}
                <Check aria-hidden="true" className="size-4 shrink-0 text-sla-ok" />
              </b>
              <span className="text-sm text-ink-2 tabular-nums">{formatTime(time)}</span>
            </li>
          )
        }
        if (isCurrent) {
          return (
            <li
              key={step.key}
              aria-current="step"
              className={`${border} ${STATE_ACCENT[ticket.sla.state]} px-4 py-3`}
            >
              <b className="font-semibold">{step.name}</b>
              <span
                className={`block text-sm font-semibold tabular-nums ${STATE_TEXT[ticket.sla.state]}`}
              >
                {ticket.sla.state === 'paused' ? `หยุดนับ ${ticket.sla.target}` : dueText()}
              </span>
            </li>
          )
        }
        return (
          <li key={step.key} className={`${border} px-4 py-3`}>
            <b className="font-semibold">{step.name}</b>
            <span className="block text-sm text-ink-2">รอขั้นก่อนหน้า</span>
          </li>
        )
      })}
    </ol>
  )
}
