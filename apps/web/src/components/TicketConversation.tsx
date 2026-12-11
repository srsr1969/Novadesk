import { formatTime, type TicketEvent } from '../lib/api'

// อักษรย่อ 2 ตัวจากชื่อผู้เขียน (ตัดวงเล็บตำแหน่งออก)
const initialsOf = (author: string) =>
  author
    .replace(/\(.*\)/, '')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => Array.from(part)[0] ?? '')
    .join('')

const Avatar = ({ initials }: { initials: string }) => (
  <span className="inline-grid size-[26px] shrink-0 place-items-center rounded-full bg-avatar text-2xs font-semibold text-ink">
    {initials}
  </span>
)

/** ประวัติการสนทนาเรียงตามเวลา: บันทึกภายในพื้นสีครีม เหตุการณ์ของระบบเป็นบรรทัดเล็กไม่มีกรอบ */
export const TicketConversation = ({ events }: { events: TicketEvent[] }) => (
  <section className="grid gap-4" aria-label="ประวัติการสนทนา">
    {events.map((event) => {
      if (event.kind === 'system') {
        return (
          <div key={event.id} className="pl-[38px] text-sm text-ink-2">
            {event.body}
            <span className="ml-2 tabular-nums">{formatTime(event.createdAt)}</span>
          </div>
        )
      }
      const internal = event.kind === 'internal_note'
      return (
        <article key={event.id} className="grid grid-cols-[26px_1fr] gap-3">
          <Avatar initials={initialsOf(event.author)} />
          <div
            className={`rounded-md border px-4 py-3 ${
              internal ? 'border-note-line bg-note' : 'border-line bg-surface'
            }`}
          >
            <div className="mb-1 flex justify-between gap-3 text-sm text-ink-2">
              <b className="font-semibold text-ink">
                {event.author}
                {internal && ' (บันทึกภายใน)'}
              </b>
              <span className="tabular-nums">{formatTime(event.createdAt)}</span>
            </div>
            {event.body.split('\n').map((line, index) => (
              <p key={index} className="mb-2 max-w-[68ch] last:mb-0">
                {line}
              </p>
            ))}
          </div>
        </article>
      )
    })}
  </section>
)
