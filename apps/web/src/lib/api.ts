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

export type TicketEvent = {
  id: number
  kind: 'customer_message' | 'reply' | 'internal_note' | 'system'
  author: string
  body: string
  createdAt: string
}

export type TicketDetail = {
  id: number
  code: string
  title: string
  priority: 1 | 2 | 3 | 4
  status: TicketStatus
  requiresOnsite: boolean
  channel: TicketChannel | null
  reportedAt: string
  acknowledgedAt: string | null
  onsiteAt: string | null
  resolvedAt: string | null
  customer: { id: string; name: string; contactName: string; contactPhone: string }
  contract: Contract
  site: { id: string; name: string } | null
  engineer: { id: string; name: string; initials: string } | null
  sla: {
    stage: 'ack' | 'onsite' | 'resolve' | null
    stageName: string
    state: SlaState
    remainingMinutes: number
    usedPercent: number
    label: string
    target: string
  }
  events: TicketEvent[]
}

export type EngineerStatus = 'available' | 'busy' | 'en_route' | 'onsite' | 'off'

export type EngineerSuggestion = {
  engineerId: string
  name: string
  initials: string
  team: string
  status: EngineerStatus
  etaMinutes: number
  distanceKm: number
  sameCustomer: boolean
  fitsSla: boolean
  lateByMinutes: number
  currentSite: { id: string; name: string } | null
}

export type EngineerSuggestions = {
  ticket: { code: string; siteId: string | null; requiresOnsite: boolean }
  remainingMinutes: number
  items: EngineerSuggestion[]
}

export type DispatchStatus = 'assigned' | 'en_route' | 'onsite' | 'done'

export type Dispatch = {
  id: number
  ticketCode: string
  engineerId: string
  engineerName: string
  status: DispatchStatus
  etaMinutes: number
  assignedAt: string
  enRouteAt: string | null
  onsiteAt: string | null
  doneAt: string | null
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

const timeFormat = new Intl.DateTimeFormat('th-TH', {
  timeZone: 'Asia/Bangkok',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false
})

/** เวลา ISO เป็น HH:mm ตามเวลาประเทศไทย */
export const formatTime = (iso: string) => timeFormat.format(new Date(iso))

/** นาทีเป็นข้อความแสดงไม่เกิน 2 หน่วย เช่น 25 นาที, 1 ชม. 15 นาที */
export const formatDuration = (totalMinutes: number) => {
  const minutes = Math.max(0, Math.round(totalMinutes))
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  if (hours === 0) return `${rest} นาที`
  return rest === 0 ? `${hours} ชม.` : `${hours} ชม. ${rest} นาที`
}

/** ชื่อต้นของช่าง ใช้ในปุ่มและ Toast เช่น "ส่งวิชัยไปหน้างาน" */
export const firstName = (fullName: string) => fullName.split(' ')[0] ?? fullName

/** YYYY-MM-DD เป็นวันที่แบบไทย เช่น 30 ก.ย. 2569 */
export const formatThaiDate = (date: string) => {
  const [year, month, day] = date.split('-').map(Number)
  return `${day} ${THAI_MONTHS[(month ?? 1) - 1]} ${(year ?? 0) + 543}`
}
