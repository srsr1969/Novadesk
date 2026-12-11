// ชนิดข้อมูลและตัวช่วยเรียก NovaDesk API (Vite ส่งต่อ /api ไปที่พอร์ต 3000)

export type ContractTier = 'premium' | 'standard' | 'basic'
export type TicketStatus =
  'new' | 'acknowledged' | 'in_progress' | 'en_route' | 'waiting_customer' | 'resolved'
export type TicketChannel = 'phone' | 'email' | 'line' | 'portal'
export const TICKET_CHANNEL_OPTIONS: { value: TicketChannel; label: string }[] = [
  { value: 'phone', label: 'โทรศัพท์' },
  { value: 'email', label: 'อีเมล' },
  { value: 'line', label: 'LINE' },
  { value: 'portal', label: 'พอร์ทัลลูกค้า' }
]
export const TIER_OPTIONS: { value: ContractTier; label: string }[] = [
  { value: 'premium', label: 'Premium' },
  { value: 'standard', label: 'Standard' },
  { value: 'basic', label: 'Basic' }
]

export type Customer = { id: string; name: string }
export type Contract = {
  id: string
  number: string
  customerId: string
  tier: ContractTier
  startDate: string
  endDate: string
}

export type SlaState = 'ok' | 'risk' | 'breach' | 'paused'

export type TicketListItem = {
  id: number
  code: string
  title: string
  priority: 1 | 2 | 3 | 4
  status: TicketStatus
  statusLabel: string
  requiresOnsite: boolean
  customer: { id: string; name: string }
  contract: { id: string; number: string; tier: ContractTier; tierLabel: string }
  engineer: { id: string; name: string; initials: string } | null
  sla: { state: SlaState; label: string; target: string; usedPercent: number }
}

export type AlertRule = { id: string; title: string; description: string; enabled: boolean }
export type TierRow = {
  tier: ContractTier
  tierLabel: string
  hours: string
  ack: string
  onsite: string
  resolve: string
}
export type SlaSummary = {
  asOf: string
  compliance: { percent: number | null; target: number; total: number; met: number }
  breachNow: { count: number; maxOverdueMinutes: number }
  riskWithinHour: { count: number; unassigned: number }
  paused: { count: number }
  attention: TicketListItem[]
  breachByCustomer: { customerId: string; customerName: string; count: number }[]
  tiers: TierRow[]
  alertRules: AlertRule[]
}

type ApiError = { error: { code: string; message: string } }

export const getJson = async <T>(path: string, signal?: AbortSignal): Promise<T> => {
  const res = await fetch(path, { signal })
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as ApiError | null
    throw new Error(body?.error.message ?? `เรียก ${path} ไม่สำเร็จ (${res.status})`)
  }
  return (await res.json()) as T
}

export const postJson = async <T>(
  path: string,
  body: unknown,
  signal?: AbortSignal
): Promise<T> => {
  const res = await fetch(path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
    signal
  })
  if (!res.ok) {
    const data = (await res.json().catch(() => null)) as ApiError | null
    throw new Error(data?.error.message ?? `บันทึกไม่สำเร็จ (${res.status}) ลองใหม่อีกครั้ง`)
  }
  return (await res.json()) as T
}

export const patchJson = async <T>(path: string, body: unknown): Promise<T> => {
  const res = await fetch(path, {
    method: 'PATCH',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body)
  })
  if (!res.ok) {
    const data = (await res.json().catch(() => null)) as ApiError | null
    throw new Error(data?.error.message ?? `บันทึกไม่สำเร็จ (${res.status}) ลองใหม่อีกครั้ง`)
  }
  return (await res.json()) as T
}

const THAI_MONTHS = [
  'ม.ค.',
  'ก.พ.',
  'มี.ค.',
  'เม.ย.',
  'พ.ค.',
  'มิ.ย.',
  'ก.ค.',
  'ส.ค.',
  'ก.ย.',
  'ต.ค.',
  'พ.ย.',
  'ธ.ค.'
]

/** YYYY-MM-DD เป็นวันที่แบบไทย เช่น 30 ก.ย. 2569 */
export const formatThaiDate = (date: string) => {
  const [year, month, day] = date.split('-').map(Number)
  return `${day} ${THAI_MONTHS[(month ?? 1) - 1]} ${(year ?? 0) + 543}`
}
