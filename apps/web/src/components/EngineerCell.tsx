import { User } from 'lucide-react'
import type { TicketListItem } from '../lib/api'

// Avatar ช่าง ถ้ายังไม่มีช่างใช้วงเส้นประกับไอคอน user
// (ยังไม่มีหน้าส่งช่าง จึงแสดงข้อความ ไม่ใช่ลิงก์ "ส่งช่าง")
export const EngineerCell = ({ engineer }: { engineer: TicketListItem['engineer'] }) =>
  engineer ? (
    <span className="inline-flex items-center gap-2 whitespace-nowrap">
      <span className="inline-grid size-[26px] shrink-0 place-items-center rounded-full bg-avatar text-2xs font-semibold text-ink">
        {engineer.initials}
      </span>
      {engineer.name}
    </span>
  ) : (
    <span className="inline-flex items-center gap-2 whitespace-nowrap text-ink-2">
      <span className="inline-grid size-[26px] shrink-0 place-items-center rounded-full border-[1.5px] border-dashed border-line-strong text-ink-3">
        <User aria-hidden="true" className="size-3.5" />
      </span>
      ยังไม่มีช่าง
    </span>
  )
