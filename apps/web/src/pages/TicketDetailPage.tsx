import { Building2, Calendar, FileText, MapPin, Phone } from 'lucide-react'
import { useCallback, useEffect, useState, type CSSProperties, type ReactNode } from 'react'
import { Link, useParams } from 'react-router'
import { DispatchPanel } from '../components/DispatchPanel'
import { SlaSteps } from '../components/SlaSteps'
import { TicketConversation } from '../components/TicketConversation'
import { PriorityBars, TierBadge } from '../components/TicketBadges'
import { Toast } from '../components/Toast'
import {
  formatThaiDate,
  formatTime,
  getJson,
  TICKET_CHANNEL_OPTIONS,
  TIER_OPTIONS,
  type TicketDetail
} from '../lib/api'

type State =
  | { kind: 'loading' }
  | { kind: 'error'; message: string }
  | { kind: 'ready'; ticket: TicketDetail; loadedAt: Date }

const bangkokDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bangkok' })

const reportedText = (ticket: TicketDetail) => {
  const reported = new Date(ticket.reportedAt)
  const day =
    bangkokDay.format(reported) === bangkokDay.format(new Date())
      ? 'วันนี้'
      : formatThaiDate(bangkokDay.format(reported))
  const channel = TICKET_CHANNEL_OPTIONS.find((c) => c.value === ticket.channel)
  return `${channel ? `แจ้งทาง${channel.label}` : 'แจ้งเมื่อ'} ${day} ${formatTime(ticket.reportedAt)}`
}

const SLA_TEXT = {
  ok: 'text-sla-ok',
  risk: 'text-sla-risk',
  breach: 'text-sla-breach',
  paused: 'text-ink-2'
} as const

const SlaPanel = ({ ticket, loadedAt }: { ticket: TicketDetail; loadedAt: Date }) => {
  const { sla } = ticket
  const due = new Date(loadedAt.getTime() + sla.remainingMinutes * 60_000)
  return (
    <section className="rounded-md border border-line bg-surface">
      <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
        <h2 className="text-base font-semibold">SLA ขั้นถัดไป</h2>
        {sla.stage && sla.state !== 'paused' && (
          <span className="text-sm text-ink-2">
            {sla.stageName}ภายใน {sla.target.replace('SLA ', '')}
          </span>
        )}
      </div>
      <div className="p-4">
        <p className={`mb-2 text-lg font-semibold ${SLA_TEXT[sla.state]}`}>
          {sla.state === 'paused' ? `${sla.stageName} หยุดนับ` : sla.label}
        </p>
        {sla.stage && (
          <div
            className="fuse"
            data-state={sla.state}
            style={{ '--used': sla.usedPercent } as CSSProperties}
          >
            <div className="fuse-track">
              <div className="fuse-fill" />
            </div>
            <div className="fuse-label">
              <span>รับแจ้ง {formatTime(ticket.reportedAt)}</span>
              <span>
                {sla.state === 'paused'
                  ? `เหตุผล ${sla.target}`
                  : `ครบกำหนด ${formatTime(due.toISOString())}`}
              </span>
            </div>
          </div>
        )}
      </div>
    </section>
  )
}

const DetailRow = ({
  icon,
  label,
  children
}: {
  icon: ReactNode
  label: string
  children: ReactNode
}) => (
  <>
    <dt className="flex items-center gap-1.5 text-ink-2">
      {icon}
      {label}
    </dt>
    <dd>{children}</dd>
  </>
)

const CustomerPanel = ({ ticket }: { ticket: TicketDetail }) => {
  const tier = TIER_OPTIONS.find((t) => t.value === ticket.contract.tier)
  return (
    <section className="rounded-md border border-line bg-surface">
      <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
        <h2 className="text-base font-semibold">ลูกค้าและสัญญา</h2>
      </div>
      <dl className="m-0 grid grid-cols-[112px_1fr] gap-x-3 gap-y-2 p-4 text-sm">
        <DetailRow
          icon={<Building2 aria-hidden="true" className="size-3.5 shrink-0" />}
          label="ลูกค้า"
        >
          {ticket.customer.name}
        </DetailRow>
        <DetailRow
          icon={<FileText aria-hidden="true" className="size-3.5 shrink-0" />}
          label="สัญญา"
        >
          {ticket.contract.number}{' '}
          <TierBadge tier={ticket.contract.tier} label={tier?.label ?? ticket.contract.tier} />
        </DetailRow>
        <DetailRow
          icon={<Calendar aria-hidden="true" className="size-3.5 shrink-0" />}
          label="เวลาบริการ"
        >
          {ticket.contract.tier === 'premium' ? '24 ชม. ทุกวัน' : 'จ.-ศ. 08:30-17:30'}
        </DetailRow>
        <DetailRow
          icon={<MapPin aria-hidden="true" className="size-3.5 shrink-0" />}
          label="หน้างาน"
        >
          {ticket.site?.name ?? 'ยังไม่ระบุหน้างาน'}
        </DetailRow>
        <DetailRow
          icon={<Calendar aria-hidden="true" className="size-3.5 shrink-0" />}
          label="สิ้นสุดสัญญา"
        >
          {formatThaiDate(ticket.contract.endDate)}
        </DetailRow>
      </dl>
    </section>
  )
}

export const TicketDetailPage = () => {
  const { code = '' } = useParams()
  const [state, setState] = useState<State>({ kind: 'loading' })
  const [toast, setToast] = useState<string | null>(null)
  const closeToast = useCallback(() => setToast(null), [])

  useEffect(() => {
    const controller = new AbortController()
    setState({ kind: 'loading' })
    getJson<TicketDetail>(`/api/tickets/${encodeURIComponent(code)}`, controller.signal)
      .then((ticket) => setState({ kind: 'ready', ticket, loadedAt: new Date() }))
      .catch((error: unknown) => {
        if (controller.signal.aborted) return
        const message = error instanceof Error ? error.message : 'โหลด Ticket ไม่สำเร็จ'
        setState({ kind: 'error', message })
      })
    return () => controller.abort()
  }, [code])

  return (
    <div className="px-8 pt-6 pb-8">
      <div className="mb-2 text-sm text-ink-2">
        <Link className="text-brand hover:underline" to="/tickets">
          คิวงาน
        </Link>{' '}
        / <span className="normal-nums">{code}</span>
      </div>

      {state.kind === 'loading' && <p className="text-ink-2">กำลังโหลด Ticket...</p>}

      {state.kind === 'error' && (
        <p role="alert" className="rounded-md border border-line bg-surface px-4 py-3">
          {state.message} กลับไปที่{' '}
          <Link className="text-brand hover:underline" to="/tickets">
            คิวงาน
          </Link>{' '}
          เพื่อเลือก Ticket อีกครั้ง
        </p>
      )}

      {state.kind === 'ready' && (
        <>
          <div className="mb-4">
            <h1 className="text-xl font-semibold">{state.ticket.title}</h1>
            <div className="mt-0.5 flex items-center gap-2 text-sm text-ink-2">
              {state.ticket.customer.name}
              <TierBadge
                tier={state.ticket.contract.tier}
                label={
                  TIER_OPTIONS.find((t) => t.value === state.ticket.contract.tier)?.label ??
                  state.ticket.contract.tier
                }
              />
              <PriorityBars level={state.ticket.priority} showWord />
              <span className="inline-flex items-center gap-1">
                {state.ticket.channel === 'phone' && (
                  <Phone aria-hidden="true" className="size-3.5 shrink-0" />
                )}
                {reportedText(state.ticket)}
              </span>
            </div>
          </div>

          <SlaSteps ticket={state.ticket} loadedAt={state.loadedAt} />

          <div className="grid grid-cols-[minmax(0,1fr)_348px] items-start gap-6">
            <TicketConversation events={state.ticket.events} />
            <aside className="grid gap-4" aria-label="รายละเอียด Ticket">
              <SlaPanel ticket={state.ticket} loadedAt={state.loadedAt} />
              {state.ticket.requiresOnsite && state.ticket.status !== 'resolved' && (
                <DispatchPanel ticketCode={state.ticket.code} onDispatched={setToast} />
              )}
              <CustomerPanel ticket={state.ticket} />
            </aside>
          </div>
        </>
      )}

      <Toast message={toast} onClose={closeToast} />
    </div>
  )
}
