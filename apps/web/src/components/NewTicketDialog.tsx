import { useEffect, useRef, useState, type FormEvent } from 'react'
import {
  formatThaiDate,
  getJson,
  postJson,
  TICKET_CHANNEL_OPTIONS,
  type Contract,
  type Customer
} from '../lib/api'

const TIER_TEXT = { premium: 'Premium', standard: 'Standard', basic: 'Basic' } as const
const PRIORITY_OPTIONS = [
  { value: '1', label: 'P1 วิกฤต' },
  { value: '2', label: 'P2 สูง' },
  { value: '3', label: 'P3 ปานกลาง' },
  { value: '4', label: 'P4 คำขอบริการ' }
]

// ข้อความตรวจข้อมูลจาก API อยู่ในรูป "ข้อมูลไม่ถูกต้อง field: ข้อความ, field: ข้อความ"
// ตัดชื่อ field ภาษาอังกฤษออก เหลือข้อความไทยที่ผู้ใช้อ่านรู้เรื่อง
const VALIDATION_PREFIX = 'ข้อมูลไม่ถูกต้อง '
const friendlyMessage = (message: string) =>
  message.startsWith(VALIDATION_PREFIX)
    ? `กรอกข้อมูลให้ครบแล้วบันทึกอีกครั้ง: ${message.slice(VALIDATION_PREFIX.length).replace(/(^|, )[A-Za-z.]+: /g, '$1')}`
    : message

const fieldClass =
  'w-full rounded-sm border border-line-strong bg-surface px-2.5 py-1.5 disabled:bg-paper disabled:text-ink-2'

type Props = {
  open: boolean
  customers: Customer[]
  onClose: () => void
  onCreated: (code: string) => void
}

type Form = {
  customerId: string
  contractId: string
  title: string
  priority: string
  channel: string
  requiresOnsite: boolean
}
const EMPTY: Form = {
  customerId: '',
  contractId: '',
  title: '',
  priority: '',
  channel: '',
  requiresOnsite: false
}

// ฟอร์มรับแจ้งเหตุ: ไม่เลือกค่าใดไว้ล่วงหน้า ให้ API ตรวจและตอบข้อความภาษาไทย
export const NewTicketDialog = ({ open, customers, onClose, onCreated }: Props) => {
  const ref = useRef<HTMLDialogElement>(null)
  const [form, setForm] = useState<Form>(EMPTY)
  const [contracts, setContracts] = useState<Contract[]>([])
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    if (open && !dialog.open) {
      setForm(EMPTY)
      setContracts([])
      setError(null)
      dialog.showModal()
    } else if (!open && dialog.open) {
      dialog.close()
    }
  }, [open])

  useEffect(() => {
    if (!form.customerId) return
    const controller = new AbortController()
    getJson<{ items: Contract[] }>(
      `/api/contracts?customerId=${encodeURIComponent(form.customerId)}`,
      controller.signal
    )
      .then((data) => setContracts(data.items))
      .catch((e: unknown) => {
        if (controller.signal.aborted) return
        setError(e instanceof Error ? e.message : 'โหลดสัญญาของลูกค้าไม่สำเร็จ ลองเลือกลูกค้าอีกครั้ง')
      })
    return () => controller.abort()
  }, [form.customerId])

  const set = <K extends keyof Form>(key: K, value: Form[K]) =>
    setForm((prev) => ({ ...prev, [key]: value }))

  const changeCustomer = (customerId: string) => {
    setContracts([])
    setForm((prev) => ({ ...prev, customerId, contractId: '' }))
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (submitting) return
    setSubmitting(true)
    setError(null)
    try {
      const created = await postJson<{ code: string }>('/api/tickets', {
        customerId: form.customerId,
        contractId: form.contractId,
        title: form.title,
        priority: form.priority ? Number(form.priority) : undefined,
        channel: form.channel || undefined,
        requiresOnsite: form.requiresOnsite
      })
      onCreated(created.code)
    } catch (e) {
      setError(
        e instanceof Error && e.message
          ? friendlyMessage(e.message)
          : 'บันทึกไม่ได้ ตรวจว่า API ทำงานอยู่ (npm run dev) แล้วลองใหม่'
      )
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      aria-labelledby="new-ticket-title"
      className="m-auto w-[520px] max-w-[calc(100vw-2rem)] rounded-md border border-line bg-surface p-0 text-ink backdrop:bg-ink/40"
    >
      <form onSubmit={submit} noValidate className="grid gap-4 p-6">
        <h2 id="new-ticket-title" className="text-lg font-semibold">
          รับแจ้งเหตุ
        </h2>

        <label className="grid gap-1">
          <span className="text-sm text-ink-2">ลูกค้า</span>
          <select
            className={fieldClass}
            value={form.customerId}
            onChange={(e) => changeCustomer(e.target.value)}
          >
            <option value="">เลือกลูกค้า</option>
            {customers.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>

        <label className="grid gap-1">
          <span className="text-sm text-ink-2">สัญญา</span>
          <select
            className={fieldClass}
            value={form.contractId}
            disabled={!form.customerId}
            onChange={(e) => set('contractId', e.target.value)}
          >
            <option value="">{form.customerId ? 'เลือกสัญญา' : 'เลือกลูกค้าก่อน'}</option>
            {contracts.map((c) => (
              <option key={c.id} value={c.id}>
                {c.number} · {TIER_TEXT[c.tier]} · สิ้นสุด {formatThaiDate(c.endDate)}
              </option>
            ))}
          </select>
        </label>

        <label className="grid gap-1">
          <span className="text-sm text-ink-2">เรื่อง</span>
          <input
            className={fieldClass}
            type="text"
            value={form.title}
            onChange={(e) => set('title', e.target.value)}
          />
        </label>

        <div className="grid grid-cols-2 gap-4">
          <label className="grid gap-1">
            <span className="text-sm text-ink-2">ระดับความสำคัญ</span>
            <select
              className={fieldClass}
              value={form.priority}
              onChange={(e) => set('priority', e.target.value)}
            >
              <option value="">เลือกระดับ</option>
              {PRIORITY_OPTIONS.map((p) => (
                <option key={p.value} value={p.value}>
                  {p.label}
                </option>
              ))}
            </select>
          </label>
          <label className="grid gap-1">
            <span className="text-sm text-ink-2">ช่องทางแจ้ง</span>
            <select
              className={fieldClass}
              value={form.channel}
              onChange={(e) => set('channel', e.target.value)}
            >
              <option value="">เลือกช่องทาง</option>
              {TICKET_CHANNEL_OPTIONS.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </select>
          </label>
        </div>

        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            className="size-4 accent-brand"
            checked={form.requiresOnsite}
            onChange={(e) => set('requiresOnsite', e.target.checked)}
          />
          ต้องไปหน้างาน
        </label>

        {error && (
          <p
            role="alert"
            className="rounded-sm border border-line-strong bg-paper px-3 py-2 text-sm"
          >
            {error}
          </p>
        )}

        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-sm border border-line-strong bg-surface px-3.5 py-1.5 hover:bg-paper"
          >
            ยกเลิก
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="rounded-sm border border-brand bg-brand px-3.5 py-1.5 font-medium text-white hover:bg-brand-hover disabled:opacity-60"
          >
            {submitting ? 'กำลังบันทึก...' : 'บันทึก'}
          </button>
        </div>
      </form>
    </dialog>
  )
}
