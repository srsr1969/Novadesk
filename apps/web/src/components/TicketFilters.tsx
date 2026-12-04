import { ChevronDown } from 'lucide-react'
import { TIER_OPTIONS, type ContractTier, type Customer } from '../lib/api'

const selectClass =
  'appearance-none rounded-sm border border-line-strong bg-surface py-1 pr-7 pl-2.5 text-sm hover:bg-paper'

type Props = {
  customers: Customer[]
  customerId: string
  tier: ContractTier | ''
  onCustomerChange: (id: string) => void
  onTierChange: (tier: ContractTier | '') => void
}

// ตัวกรองลูกค้าและระดับสัญญา (ตัวกรองทีมและช่างอยู่นอกขอบเขตรอบนี้)
export const TicketFilters = ({
  customers,
  customerId,
  tier,
  onCustomerChange,
  onTierChange
}: Props) => (
  <div className="mb-3 flex flex-wrap items-center gap-2">
    <label className="relative inline-flex items-center">
      <span className="sr-only">กรองตามลูกค้า</span>
      <select
        className={selectClass}
        value={customerId}
        onChange={(e) => onCustomerChange(e.target.value)}
      >
        <option value="">ลูกค้า: ทั้งหมด</option>
        {customers.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name}
          </option>
        ))}
      </select>
      <ChevronDown
        aria-hidden="true"
        className="pointer-events-none absolute right-2 size-3.5 text-ink-2"
      />
    </label>
    <label className="relative inline-flex items-center">
      <span className="sr-only">กรองตามระดับสัญญา</span>
      <select
        className={selectClass}
        value={tier}
        onChange={(e) => onTierChange(e.target.value as ContractTier | '')}
      >
        <option value="">สัญญา: ทั้งหมด</option>
        {TIER_OPTIONS.map((t) => (
          <option key={t.value} value={t.value}>
            {t.label}
          </option>
        ))}
      </select>
      <ChevronDown
        aria-hidden="true"
        className="pointer-events-none absolute right-2 size-3.5 text-ink-2"
      />
    </label>
    <span className="ml-auto text-sm text-ink-2">เรียงตาม: เวลาที่เหลือของ SLA (น้อยไปมาก)</span>
  </div>
)
