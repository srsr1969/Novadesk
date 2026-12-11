import { ChevronDown, Truck, User } from 'lucide-react'
import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
import {
  firstName,
  formatDuration,
  getJson,
  postJson,
  type Dispatch,
  type DispatchStatus,
  type EngineerSuggestion,
  type EngineerSuggestions
} from '../lib/api'

const DISPATCH_STATUS_LABEL: Record<DispatchStatus, string> = {
  assigned: 'ส่งช่างแล้ว รอออกเดินทาง',
  en_route: 'ช่างกำลังเดินทาง',
  onsite: 'ช่างถึงหน้างานแล้ว',
  done: 'ช่างแก้ไขเสร็จแล้ว'
}

type Data =
  | { kind: 'loading' }
  | { kind: 'error'; message: string }
  | { kind: 'ready'; suggestions: EngineerSuggestion[]; active: Dispatch | null }

const Avatar = ({ initials }: { initials: string }) => (
  <span className="inline-grid size-[26px] shrink-0 place-items-center rounded-full bg-avatar text-2xs font-semibold text-ink">
    {initials}
  </span>
)

const whereText = (engineer: EngineerSuggestion) => {
  const site = engineer.currentSite?.name
  const base =
    engineer.status === 'en_route' && site
      ? `กำลังไป ${site}`
      : engineer.status === 'onsite' && site
        ? `อยู่ที่ ${site}`
        : engineer.status === 'busy'
          ? 'กำลังทำงานอื่น'
          : 'ว่าง'
  return engineer.sameCustomer ? `${base} · ลูกค้ารายเดียวกัน` : base
}

/** แผงส่งช่างไปหน้างาน: ตัวเลือกช่างเป็น listbox ใช้คีย์บอร์ดได้ (design.md หัวข้อ 8) */
export const DispatchPanel = ({
  ticketCode,
  onDispatched
}: {
  ticketCode: string
  onDispatched: (message: string) => void
}) => {
  const [data, setData] = useState<Data>({ kind: 'loading' })
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [open, setOpen] = useState(false)
  const [activeIndex, setActiveIndex] = useState(0)
  const [submitting, setSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState<string | null>(null)
  const [focusActive, setFocusActive] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  const activeRef = useRef<HTMLDivElement>(null)
  const uid = useId()
  const labelId = `${uid}-label`
  const listboxId = `${uid}-listbox`
  const optionId = (index: number) => `${uid}-option-${index}`

  const load = useCallback(
    async (signal?: AbortSignal) => {
      try {
        const [suggestions, dispatchList] = await Promise.all([
          getJson<EngineerSuggestions>(`/api/tickets/${ticketCode}/engineer-suggestions`, signal),
          getJson<{ items: Dispatch[] }>('/api/dispatches', signal)
        ])
        const active =
          dispatchList.items.find((d) => d.ticketCode === ticketCode && d.status !== 'done') ?? null
        setData({ kind: 'ready', suggestions: suggestions.items, active })
      } catch (error: unknown) {
        if (signal?.aborted) return
        setData({
          kind: 'error',
          message: error instanceof Error ? error.message : 'โหลดรายชื่อช่างไม่สำเร็จ'
        })
      }
    },
    [ticketCode]
  )

  useEffect(() => {
    const controller = new AbortController()
    void load(controller.signal)
    return () => controller.abort()
  }, [load])

  // ส่งช่างสำเร็จแล้วปุ่มเดิมหายไป ย้ายโฟกัสมาที่ข้อความผลลัพธ์เพื่อไม่ให้ผู้ใช้คีย์บอร์ดหลุดจากแผง
  useEffect(() => {
    if (focusActive && data.kind === 'ready' && data.active) {
      activeRef.current?.focus()
      setFocusActive(false)
    }
  }, [focusActive, data])

  // คลิกนอกแผงปิดรายการช่าง
  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [open])

  const suggestions = data.kind === 'ready' ? data.suggestions : []
  const selected = suggestions.find((s) => s.engineerId === selectedId) ?? null

  const choose = (index: number) => {
    const item = suggestions[index]
    if (item) setSelectedId(item.engineerId)
    setOpen(false)
  }

  const openList = () => {
    const selectedIndex = suggestions.findIndex((s) => s.engineerId === selectedId)
    setActiveIndex(selectedIndex >= 0 ? selectedIndex : 0)
    setOpen(true)
  }

  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>) => {
    const last = suggestions.length - 1
    if (last < 0) return
    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault()
        if (!open) openList()
        else setActiveIndex((i) => Math.min(i + 1, last))
        break
      case 'ArrowUp':
        e.preventDefault()
        if (!open) openList()
        else setActiveIndex((i) => Math.max(i - 1, 0))
        break
      case 'Home':
        if (open) {
          e.preventDefault()
          setActiveIndex(0)
        }
        break
      case 'End':
        if (open) {
          e.preventDefault()
          setActiveIndex(last)
        }
        break
      case 'Enter':
      case ' ':
        e.preventDefault()
        if (open) choose(activeIndex)
        else openList()
        break
      case 'Escape':
        if (open) {
          e.preventDefault()
          setOpen(false)
        }
        break
      case 'Tab':
        setOpen(false)
        break
    }
  }

  const submit = async () => {
    if (!selected || submitting) return
    setSubmitting(true)
    setSubmitError(null)
    try {
      await postJson<Dispatch>(`/api/tickets/${ticketCode}/dispatches`, {
        engineerId: selected.engineerId
      })
      setSelectedId(null)
      onDispatched(`ส่ง${firstName(selected.name)}ไปหน้างานแล้ว`)
      await load()
      setFocusActive(true)
    } catch (error: unknown) {
      setSubmitError(error instanceof Error ? error.message : 'ส่งช่างไม่สำเร็จ ลองใหม่อีกครั้ง')
    } finally {
      setSubmitting(false)
    }
  }

  const cancel = () => {
    setSelectedId(null)
    setOpen(false)
    setSubmitError(null)
  }

  return (
    <section className="rounded-md border border-line bg-surface" ref={rootRef}>
      <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
        <h2 className="text-base font-semibold">ส่งช่างไปหน้างาน</h2>
      </div>
      <div className="p-4">
        {data.kind === 'loading' && <p className="text-sm text-ink-2">กำลังโหลดรายชื่อช่าง...</p>}

        {data.kind === 'error' && (
          <p role="alert" className="text-sm">
            {data.message}
          </p>
        )}

        {data.kind === 'ready' && data.active && (
          <div
            ref={activeRef}
            tabIndex={-1}
            className="-m-1 rounded-sm p-1 outline-none focus-visible:ring-3"
          >
            <p className="font-semibold">ส่ง{firstName(data.active.engineerName)}ไปหน้างานแล้ว</p>
            <p className="mt-1 inline-flex items-center gap-1.5 text-sm text-ink-2">
              <Truck aria-hidden="true" className="size-3.5" />
              {DISPATCH_STATUS_LABEL[data.active.status]} · ETA{' '}
              <span className="tabular-nums">{formatDuration(data.active.etaMinutes)}</span>
            </p>
          </div>
        )}

        {data.kind === 'ready' && !data.active && (
          <>
            <div id={labelId} className="mb-1 text-sm text-ink-2">
              ช่างผู้รับผิดชอบ
            </div>
            <button
              type="button"
              role="combobox"
              aria-haspopup="listbox"
              aria-expanded={open}
              aria-controls={listboxId}
              aria-labelledby={labelId}
              aria-activedescendant={open ? optionId(activeIndex) : undefined}
              onClick={() => (open ? setOpen(false) : openList())}
              onKeyDown={onKeyDown}
              className={`flex w-full items-center justify-between rounded-sm border bg-surface px-2.5 py-1 text-left ${
                open ? 'border-brand ring-3 ring-brand/35' : 'border-line-strong'
              }`}
            >
              <span className="inline-flex items-center gap-2">
                {selected ? (
                  <Avatar initials={selected.initials} />
                ) : (
                  <span className="inline-grid size-[26px] shrink-0 place-items-center rounded-full border-[1.5px] border-dashed border-line-strong text-ink-3">
                    <User aria-hidden="true" className="size-3.5" />
                  </span>
                )}
                {selected ? selected.name : 'ยังไม่มีช่าง'}
              </span>
              <ChevronDown
                aria-hidden="true"
                className={`size-4 shrink-0 text-ink-2 ${open ? 'rotate-180' : ''}`}
              />
            </button>

            {open && (
              <div className="mt-2 rounded-md border border-line-strong bg-surface">
                <div className="px-3 pt-2 text-xs text-ink-2">
                  เรียงตามเวลาเดินทางถึงหน้างานโดยประมาณ
                </div>
                {suggestions.length === 0 ? (
                  <p className="px-3 py-3 text-sm text-ink-2">
                    ตอนนี้ไม่มีช่างที่เข้างาน ติดต่อหัวหน้าทีมเพื่อจัดช่างเพิ่ม
                  </p>
                ) : (
                  <ul
                    id={listboxId}
                    role="listbox"
                    aria-label="เลือกช่าง"
                    className="m-0 list-none p-1"
                  >
                    {suggestions.map((engineer, index) => (
                      <li
                        key={engineer.engineerId}
                        id={optionId(index)}
                        role="option"
                        aria-selected={engineer.engineerId === selectedId}
                        onMouseEnter={() => setActiveIndex(index)}
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => choose(index)}
                        className={`grid cursor-pointer grid-cols-[26px_1fr_auto] items-center gap-2 rounded-sm px-2 py-1.5 ${
                          index === activeIndex ? 'bg-brand-soft' : ''
                        }`}
                      >
                        <Avatar initials={engineer.initials} />
                        <span>
                          {engineer.name}
                          <small className="block text-xs leading-snug text-ink-2">
                            {whereText(engineer)}
                          </small>
                        </span>
                        <span
                          className={`text-right text-sm leading-tight font-semibold tabular-nums ${
                            engineer.fitsSla ? 'text-ink' : 'text-sla-breach'
                          }`}
                        >
                          {formatDuration(engineer.etaMinutes)}
                          <small
                            className={`block text-xs font-medium ${
                              engineer.fitsSla ? 'text-ink-2' : 'text-sla-breach'
                            }`}
                          >
                            {engineer.fitsSla
                              ? 'ทัน SLA'
                              : `ไม่ทัน ${formatDuration(engineer.lateByMinutes)}`}
                          </small>
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
                <div className="border-t border-line px-3 py-2 text-xs text-ink-2">
                  กด Enter เพื่อเลือก, Esc เพื่อปิด
                </div>
              </div>
            )}

            {submitError && (
              <p
                role="alert"
                className="mt-3 rounded-sm border border-line-strong px-3 py-2 text-sm"
              >
                {submitError}
              </p>
            )}

            <div className="mt-3 flex justify-end gap-2">
              <button
                type="button"
                onClick={cancel}
                className="inline-flex items-center gap-1.5 rounded-sm border border-line-strong bg-surface px-3.5 py-1.5 font-medium text-ink hover:bg-paper"
              >
                ยกเลิก
              </button>
              <button
                type="button"
                disabled={!selected || submitting}
                onClick={() => void submit()}
                className="inline-flex items-center gap-1.5 rounded-sm border border-brand bg-brand px-3.5 py-1.5 font-medium text-white hover:bg-brand-hover disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-brand"
              >
                <Truck aria-hidden="true" className="size-4" />
                {selected ? `ส่ง${firstName(selected.name)}ไปหน้างาน` : 'ส่งช่างไปหน้างาน'}
              </button>
            </div>
          </>
        )}
      </div>
    </section>
  )
}
