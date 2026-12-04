import { Plus, Search } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { NewTicketDialog } from '../components/NewTicketDialog'
import { TicketFilters } from '../components/TicketFilters'
import { TicketTable } from '../components/TicketTable'
import { getJson, type ContractTier, type Customer, type TicketListItem } from '../lib/api'

type State =
  | { kind: 'loading' }
  | { kind: 'error'; message: string }
  | { kind: 'ready'; items: TicketListItem[] }

const isTypingTarget = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  (['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName) || target.isContentEditable)

export const TicketListPage = () => {
  const [state, setState] = useState<State>({ kind: 'loading' })
  const [customers, setCustomers] = useState<Customer[]>([])
  const [search, setSearch] = useState('')
  const [query, setQuery] = useState('')
  const [customerId, setCustomerId] = useState('')
  const [tier, setTier] = useState<ContractTier | ''>('')
  const [reloadKey, setReloadKey] = useState(0)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const searchRef = useRef<HTMLInputElement>(null)

  // หน่วงคำค้น 300ms ก่อนยิง API
  useEffect(() => {
    const timer = setTimeout(() => setQuery(search.trim()), 300)
    return () => clearTimeout(timer)
  }, [search])

  useEffect(() => {
    getJson<{ items: Customer[] }>('/api/customers')
      .then((data) => setCustomers(data.items))
      .catch(() => setCustomers([]))
  }, [])

  // ยกเลิกคำขอเก่าเมื่อเงื่อนไขเปลี่ยน
  useEffect(() => {
    const controller = new AbortController()
    const params = new URLSearchParams()
    if (query) params.set('q', query)
    if (customerId) params.set('customerId', customerId)
    if (tier) params.set('tier', tier)
    const qs = params.toString()
    getJson<{ items: TicketListItem[] }>(`/api/tickets${qs ? `?${qs}` : ''}`, controller.signal)
      .then((data) => setState({ kind: 'ready', items: data.items }))
      .catch((error: unknown) => {
        if (controller.signal.aborted) return
        const message = error instanceof Error ? error.message : 'โหลดรายการ Ticket ไม่สำเร็จ'
        setState({ kind: 'error', message })
      })
    return () => controller.abort()
  }, [query, customerId, tier, reloadKey])

  // กด / เพื่อเริ่มค้นหา
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== '/' || e.ctrlKey || e.altKey || e.metaKey) return
      if (dialogOpen || isTypingTarget(e.target)) return
      e.preventDefault()
      searchRef.current?.focus()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [dialogOpen])

  useEffect(() => {
    if (!notice) return
    const timer = setTimeout(() => setNotice(null), 6000)
    return () => clearTimeout(timer)
  }, [notice])

  const hasFilter = Boolean(search || customerId || tier)
  const clearFilters = () => {
    setSearch('')
    setQuery('')
    setCustomerId('')
    setTier('')
  }

  const items = state.kind === 'ready' ? state.items : []
  const customerCount = new Set(items.map((t) => t.customer.id)).size
  const contractCount = new Set(items.map((t) => t.contract.id)).size

  return (
    <>
      <header className="flex items-center gap-4 border-b border-line bg-surface px-8 py-3">
        <label
          className="flex max-w-[480px] flex-1 items-center gap-2 rounded-sm border border-line-strong bg-paper px-3 py-1.5 focus-within:ring-3 focus-within:ring-brand/35"
          role="search"
        >
          <Search aria-hidden="true" className="size-4 shrink-0 text-ink-2" />
          <span className="sr-only">ค้นหา Ticket</span>
          <input
            ref={searchRef}
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="ค้นหาเลข Ticket, เรื่อง, ลูกค้า หรือเลขสัญญา"
            className="min-w-0 flex-1 bg-transparent outline-none placeholder:text-ink-3"
          />
          <kbd className="rounded-[3px] border border-line-strong bg-surface px-1.5 text-xs text-ink-2">
            /
          </kbd>
        </label>
        <button
          type="button"
          onClick={() => setDialogOpen(true)}
          className="inline-flex items-center gap-1.5 rounded-sm border border-brand bg-brand px-3.5 py-1.5 font-medium text-white hover:bg-brand-hover"
        >
          <Plus aria-hidden="true" className="size-4" />
          รับแจ้งเหตุ
        </button>
      </header>

      <div className="px-8 pt-6 pb-8">
        <div className="mb-4">
          <h1 className="text-xl font-semibold">คิวงาน</h1>
          <p className="mt-0.5 text-sm text-ink-2">
            {state.kind === 'ready'
              ? `Ticket ที่ยังไม่ปิด ${items.length} รายการ จากลูกค้า ${customerCount} ราย ${contractCount} สัญญา เรียงตามเวลาที่เหลือของ SLA ขั้นถัดไป`
              : 'Ticket ที่ยังไม่ปิด'}
          </p>
        </div>

        {notice && (
          <p
            role="status"
            className="mb-3 rounded-sm border border-line-strong bg-surface px-3 py-2 text-sm"
          >
            {notice}
          </p>
        )}

        <TicketFilters
          customers={customers}
          customerId={customerId}
          tier={tier}
          onCustomerChange={setCustomerId}
          onTierChange={setTier}
        />

        {state.kind === 'loading' && <p className="text-ink-2">กำลังโหลดรายการ Ticket...</p>}

        {state.kind === 'error' && (
          <p role="alert" className="rounded-md border border-line bg-surface px-4 py-3">
            {state.message} ตรวจว่า API ทำงานอยู่ (npm run dev) แล้วโหลดหน้านี้อีกครั้ง
          </p>
        )}

        {state.kind === 'ready' && items.length > 0 && <TicketTable items={items} />}

        {state.kind === 'ready' && items.length === 0 && (
          <div className="rounded-md border border-line bg-surface px-4 py-8 text-center">
            <p>
              {hasFilter
                ? 'ไม่พบ Ticket ที่ตรงกับการค้นหา ลองคำค้นอื่นหรือล้างตัวกรอง'
                : 'ยังไม่มี Ticket ที่ยังไม่ปิด กด "รับแจ้งเหตุ" เพื่อเริ่มรับเรื่องใหม่'}
            </p>
            {hasFilter && (
              <button
                type="button"
                onClick={clearFilters}
                className="mt-3 rounded-sm border border-line-strong bg-surface px-3 py-1 text-sm hover:bg-paper"
              >
                ล้างตัวกรอง
              </button>
            )}
          </div>
        )}
      </div>

      <NewTicketDialog
        open={dialogOpen}
        customers={customers}
        onClose={() => setDialogOpen(false)}
        onCreated={(code) => {
          setDialogOpen(false)
          setNotice(`รับแจ้งเหตุแล้ว ${code}`)
          setReloadKey((k) => k + 1)
        }}
      />
    </>
  )
}
