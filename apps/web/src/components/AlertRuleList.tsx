import { Bell } from 'lucide-react'
import { useState } from 'react'
import { patchJson, type AlertRule } from '../lib/api'

// กฎแจ้งเตือน เปิดปิดได้ทีละกฎ (สลับแล้วบันทึกทันที) ใช้สีแบรนด์ ไม่ใช้สี SLA
export const AlertRuleList = ({ initialRules }: { initialRules: AlertRule[] }) => {
  const [rules, setRules] = useState(initialRules)
  const [error, setError] = useState<string | null>(null)

  const toggle = async (rule: AlertRule) => {
    const enabled = !rule.enabled
    setError(null)
    setRules((current) => current.map((r) => (r.id === rule.id ? { ...r, enabled } : r)))
    try {
      await patchJson(`/api/sla/alert-rules/${rule.id}`, { enabled })
    } catch (e) {
      setRules((current) =>
        current.map((r) => (r.id === rule.id ? { ...r, enabled: rule.enabled } : r))
      )
      setError(e instanceof Error ? e.message : 'บันทึกกฎแจ้งเตือนไม่สำเร็จ ลองใหม่อีกครั้ง')
    }
  }

  return (
    <section className="rounded-md border border-line bg-surface">
      <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
        <h2 className="flex items-center gap-1.5 text-base font-semibold">
          <Bell aria-hidden="true" className="size-4" />
          การแจ้งเตือน
        </h2>
      </div>
      {error && (
        <p role="alert" className="border-b border-line px-4 py-2 text-sm text-ink">
          {error}
        </p>
      )}
      <ul className="m-0 list-none p-0">
        {rules.map((rule) => (
          <li
            key={rule.id}
            className="grid grid-cols-[1fr_auto] gap-3 border-b border-line px-4 py-3 last:border-b-0"
          >
            <div>
              <strong id={`rule-${rule.id}`} className="block font-medium">
                {rule.title}
              </strong>
              <span className="block text-sm text-ink-2">{rule.description}</span>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={rule.enabled}
              aria-labelledby={`rule-${rule.id}`}
              onClick={() => void toggle(rule)}
              className={`relative mt-1 h-5 w-[34px] rounded-full focus-visible:ring-2 focus-visible:ring-brand/35 focus-visible:outline-none ${
                rule.enabled ? 'bg-brand' : 'bg-line-strong'
              }`}
            >
              <span
                className={`absolute top-0.5 size-4 rounded-full bg-surface ${
                  rule.enabled ? 'left-4' : 'left-0.5'
                }`}
              />
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}
