import { Link } from 'react-router'
import type { TicketListItem } from '../lib/api'
import { EngineerCell } from './EngineerCell'
import { SlaFuse, slaRowAccent } from './SlaFuse'
import { PriorityBars, StatusLabel, TierBadge } from './TicketBadges'

const th = 'px-3 py-2.5 font-normal'

export const TicketTable = ({ items }: { items: TicketListItem[] }) => (
  <div className="overflow-x-auto rounded-md border border-line bg-surface">
    <table className="w-full border-collapse text-left">
      <thead className="border-b border-line text-sm text-ink-2">
        <tr>
          <th className={th}>Ticket</th>
          <th className={th}>เรื่องและลูกค้า</th>
          <th className={th}>สัญญา</th>
          <th className={th}>ระดับ</th>
          <th className={th}>สถานะ</th>
          <th className={th}>ช่าง</th>
          <th className={th}>SLA ขั้นถัดไป</th>
        </tr>
      </thead>
      <tbody>
        {items.map((ticket) => (
          <tr
            key={ticket.id}
            className={`border-b border-line last:border-b-0 hover:bg-row-hover ${slaRowAccent(ticket.sla.state)}`}
          >
            <td className="px-3 py-3 text-sm whitespace-nowrap normal-nums">
              <Link className="text-brand hover:underline" to={`/tickets/${ticket.code}`}>
                {ticket.code}
              </Link>
            </td>
            <td className="max-w-[320px] px-3 py-3">
              <span className="block font-medium text-ink">{ticket.title}</span>
              <span className="text-sm text-ink-2">{ticket.customer.name}</span>
            </td>
            <td className="px-3 py-3">
              <TierBadge tier={ticket.contract.tier} label={ticket.contract.tierLabel} />
            </td>
            <td className="px-3 py-3">
              <PriorityBars level={ticket.priority} />
            </td>
            <td className="px-3 py-3">
              <StatusLabel status={ticket.status} label={ticket.statusLabel} />
            </td>
            <td className="px-3 py-3">
              <EngineerCell engineer={ticket.engineer} />
            </td>
            <td className="min-w-[240px] px-3 py-3">
              <SlaFuse sla={ticket.sla} />
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  </div>
)
