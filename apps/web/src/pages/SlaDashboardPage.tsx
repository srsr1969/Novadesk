import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { AlertRuleList } from '../components/AlertRuleList'
import { EngineerCell } from '../components/EngineerCell'
import { SlaFuse } from '../components/SlaFuse'
import { TierBadge } from '../components/TicketBadges'
import {
  getJson,
  TIER_OPTIONS,
  type ContractTier,
  type SlaSummary,
  type TicketListItem
} from '../lib/api'

type State =
  { kind: 'loading' } | { kind: 'error'; message: string } | { kind: 'ready'; summary: SlaSummary }

const REFRESH_MS = 60_000

const formatClock = (iso: string) =>
  new Date(iso).toLocaleTimeString('th-TH', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: 'Asia/Bangkok'
  })

/** ข้อความระยะเวลาสั้น ๆ ใช้เฉพาะ "เกินนานที่สุด" (ไม่เกิน 2 หน่วย) */
const formatOverdue = (minutes: number) => {
  if (minutes < 60) return `${minutes} นาที`
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  return rest ? `${hours} ชม. ${rest} นาที` : `${hours} ชม.`
}

const SummaryCard = ({
  title,
  children,
  note
}: {
  title: string
  children: React.ReactNode
  note?: string
}) => (
  <div className="rounded-md border border-line bg-surface p-4">
    <h2 className="text-sm font-medium text-ink-2">{title}</h2>
    <div className="mt-1 text-2xl font-semibold tabular-nums">{children}</div>
    {note && <p className="mt-1 text-sm text-ink-2">{note}</p>}
  </div>
)

const Unit = ({ children }: { children: React.ReactNode }) => (
  <small className="ml-1 text-base font-medium text-ink-2">{children}</small>
)

const AttentionRow = ({ ticket }: { ticket: TicketListItem }) => (
  <li className="grid grid-cols-[64px_minmax(0,1fr)_76px_92px_272px] items-center gap-3 border-b border-line px-4 py-3 last:border-b-0">
    <span className="text-sm whitespace-nowrap text-ink-2 normal-nums">{ticket.code}</span>
    <span>
      <span className="block font-medium">{ticket.title}</span>
      <span className="text-sm text-ink-2">
        {ticket.customer.name}, P{ticket.priority}
      </span>
    </span>
    <span className="justify-self-start">
      <TierBadge tier={ticket.contract.tier} label={ticket.contract.tierLabel} />
    </span>
    {/* Mockup แสดงเฉพาะชื่อต้น เพื่อให้คอลัมน์แคบพอ */}
    <EngineerCell
      engineer={
        ticket.engineer && { ...ticket.engineer, name: ticket.engineer.name.split(' ')[0] ?? '' }
      }
    />
    <SlaFuse sla={ticket.sla} />
  </li>
)

export const SlaDashboardPage = () => {
  const [state, setState] = useState<State>({ kind: 'loading' })
  const [tier, setTier] = useState<ContractTier | ''>('')
  const [reloadKey, setReloadKey] = useState(0)

  // โหลดใหม่เมื่อเปลี่ยนตัวกรอง และอัปเดตทุก 1 นาที
  useEffect(() => {
    const timer = setInterval(() => setReloadKey((key) => key + 1), REFRESH_MS)
    return () => clearInterval(timer)
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    getJson<SlaSummary>(`/api/sla/summary${tier ? `?tier=${tier}` : ''}`, controller.signal)
      .then((summary) => setState({ kind: 'ready', summary }))
      .catch((error: unknown) => {
        if (controller.signal.aborted) return
        const message = error instanceof Error ? error.message : 'โหลดข้อมูล SLA ไม่สำเร็จ'
        setState({ kind: 'error', message })
      })
    return () => controller.abort()
  }, [tier, reloadKey])

  return (
    <div className="px-8 pt-6 pb-8">
      <div className="mb-4 flex items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold">SLA วันนี้</h1>
          <p className="mt-0.5 text-sm text-ink-2">
            {tier ? `สัญญา ${TIER_OPTIONS.find((o) => o.value === tier)?.label}` : 'ลูกค้าทุกสัญญา'}
            {state.kind === 'ready' && ` ข้อมูล ณ ${formatClock(state.summary.asOf)} อัปเดตทุก 1 นาที`}
          </p>
        </div>
        <label className="flex items-center gap-2 text-sm text-ink-2">
          สัญญา
          <select
            value={tier}
            onChange={(e) => setTier(e.target.value as ContractTier | '')}
            className="rounded-sm border border-line-strong bg-surface px-3 py-1.5 text-base font-medium text-ink focus-visible:ring-2 focus-visible:ring-brand/35 focus-visible:outline-none"
          >
            <option value="">ทั้งหมด</option>
            {TIER_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
      </div>

      {state.kind === 'loading' && <p className="text-ink-2">กำลังโหลดข้อมูล SLA…</p>}
      {state.kind === 'error' && (
        <p role="alert" className="rounded-md border border-line bg-surface p-4">
          {state.message}{' '}
          <button
            type="button"
            className="text-brand hover:underline"
            onClick={() => setReloadKey((key) => key + 1)}
          >
            ลองใหม่
          </button>
        </p>
      )}
      {state.kind === 'ready' && <Dashboard summary={state.summary} />}
    </div>
  )
}

const Dashboard = ({ summary }: { summary: SlaSummary }) => {
  const { compliance, breachNow, riskWithinHour, paused } = summary
  const maxCustomer = Math.max(1, ...summary.breachByCustomer.map((c) => c.count))

  return (
    <>
      <section className="mb-6 grid grid-cols-4 gap-4" aria-label="สรุป SLA">
        <SummaryCard title={`ทำได้ตาม SLA (30 วัน)`}>
          {compliance.percent === null ? (
            <span className="text-ink-2">ยังไม่มีข้อมูล</span>
          ) : (
            <>
              {compliance.percent}%<Unit>เป้าหมาย {compliance.target}%</Unit>
            </>
          )}
          {compliance.percent !== null && (
            <div className="relative mt-2 h-1.5 rounded-full bg-line" aria-hidden="true">
              <span
                className="absolute inset-y-0 left-0 rounded-full bg-ink"
                style={{ width: `${compliance.percent}%` }}
              />
              <i
                className="absolute -top-1 -bottom-1 w-0.5 bg-ink"
                style={{ left: `${compliance.target}%` }}
              />
            </div>
          )}
        </SummaryCard>
        <SummaryCard
          title="เกิน SLA ตอนนี้"
          note={
            breachNow.count
              ? `เกินนานที่สุด ${formatOverdue(breachNow.maxOverdueMinutes)}`
              : 'ไม่มี Ticket ที่เกิน SLA'
          }
        >
          <span className={breachNow.count ? 'text-sla-breach' : ''}>{breachNow.count}</span>
          <Unit>Ticket</Unit>
        </SummaryCard>
        <SummaryCard title="จะเกินภายใน 1 ชม." note={`ยังไม่มีช่าง ${riskWithinHour.unassigned} รายการ`}>
          <span className={riskWithinHour.count ? 'text-sla-risk' : ''}>
            {riskWithinHour.count}
          </span>
          <Unit>Ticket</Unit>
        </SummaryCard>
        <SummaryCard title="หยุดนับ (รอลูกค้า)">
          {paused.count}
          <Unit>Ticket</Unit>
        </SummaryCard>
      </section>

      <div className="grid grid-cols-[minmax(0,1fr)_364px] items-start gap-6">
        <div className="grid gap-4">
          <section className="rounded-md border border-line bg-surface">
            <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
              <h2 className="text-base font-semibold">ต้องจัดการก่อน</h2>
              <Link className="text-brand hover:underline" to="/tickets">
                ดูในคิวงาน
              </Link>
            </div>
            {summary.attention.length ? (
              <ul className="m-0 list-none p-0">
                {summary.attention.map((ticket) => (
                  <AttentionRow key={ticket.id} ticket={ticket} />
                ))}
              </ul>
            ) : (
              <p className="px-4 py-6 text-ink-2">
                ไม่มี Ticket ที่ใกล้เกิน SLA{' '}
                <Link className="text-brand hover:underline" to="/tickets">
                  ดูคิวงานทั้งหมด
                </Link>
              </p>
            )}
          </section>

          <section className="rounded-md border border-line bg-surface">
            <div className="border-b border-line px-4 py-3">
              <h2 className="text-base font-semibold">SLA ตามระดับสัญญา</h2>
            </div>
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr>
                  {['สัญญา', 'ตอบรับ', 'ถึงหน้างาน', 'แก้ไขเสร็จ'].map((head) => (
                    <th
                      key={head}
                      scope="col"
                      className="border-b border-line px-4 py-1.5 text-left font-medium text-ink-2"
                    >
                      {head}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {summary.tiers.map((row) => (
                  <tr key={row.tier}>
                    <td className="border-b border-line px-4 py-1.5 align-top">
                      <TierBadge tier={row.tier} label={row.tierLabel} />
                      <small className="block text-xs text-ink-2">{row.hours}</small>
                    </td>
                    <td className="border-b border-line px-4 py-1.5 align-top">{row.ack}</td>
                    <td className="border-b border-line px-4 py-1.5 align-top">{row.onsite}</td>
                    <td className="border-b border-line px-4 py-1.5 align-top">{row.resolve}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="px-4 py-2 text-sm text-ink-2">
              คำขอบริการ (P4) ทุกสัญญา: แก้ไขเสร็จภายใน 3 วันทำการ ไม่มีขั้นถึงหน้างาน
            </div>
          </section>
        </div>

        <div className="grid gap-4">
          <section className="rounded-md border border-line bg-surface">
            <div className="border-b border-line px-4 py-3">
              <h2 className="text-base font-semibold">เกิน SLA แยกตามลูกค้า (30 วัน)</h2>
            </div>
            {summary.breachByCustomer.length ? (
              <div className="grid gap-3 p-4">
                {summary.breachByCustomer.map((row) => (
                  <div
                    key={row.customerId}
                    className="grid grid-cols-[140px_1fr_28px] items-center gap-2 text-sm"
                  >
                    <span>{row.customerName}</span>
                    <div className="h-2.5 rounded-sm bg-paper">
                      <span
                        className="block h-full rounded-sm bg-ink-2"
                        style={{ width: `${(row.count / maxCustomer) * 100}%` }}
                      />
                    </div>
                    <b className="text-right font-semibold">{row.count}</b>
                  </div>
                ))}
              </div>
            ) : (
              <p className="px-4 py-6 text-ink-2">ไม่มี Ticket ที่เกิน SLA ใน 30 วันที่ผ่านมา</p>
            )}
          </section>

          <AlertRuleList
            key={summary.alertRules.map((r) => r.id).join()}
            initialRules={summary.alertRules}
          />
        </div>
      </div>
    </>
  )
}
