// Export และเรียงรายการ Ticket (ย้ายมาจาก legacy/ticket-utils.ts)
// toCsv ยังมีสคริปต์รายงานภายนอกเรียกใช้ พฤติกรรมต้องเหมือนโค้ดเดิมทุกประการ
// (เช่น escape เฉพาะ title และเรียงรหัสแบบข้อความ) ดู legacy/ticket-utils.test.ts

const CSV_HEADER = 'code,title,customer,contract,tier,priority,status,sla\n'

export type CsvTicketRow = {
  code: string
  title: string | null | undefined
  customer: { name: string }
  contract: { number: string; tier: string }
  priority: number | string
  status: string
  sla: { label: string }
}

// title ครอบด้วย " และ escape " เป็น "" ส่วนคอลัมน์อื่นไม่ escape
const quoteTitle = (title: CsvTicketRow['title']) => '"' + String(title).replace(/"/g, '""') + '"'

const toCsvLine = (r: CsvTicketRow) =>
  [
    r.code,
    quoteTitle(r.title),
    r.customer.name,
    r.contract.number,
    r.contract.tier,
    r.priority,
    r.status,
    r.sla.label
  ].join(',') + '\n'

export function toCsv(rows: CsvTicketRow[]): string {
  return CSV_HEADER + rows.map(toCsvLine).join('')
}

// เรียงตามรหัส Ticket จากใหม่ไปเก่า เทียบเป็นข้อความ (ND-999 มาก่อน ND-1000) และเรียงในอาร์เรย์เดิม
export function sortByCodeDesc<T extends { code: string }>(rows: T[]): T[] {
  return rows.sort((a, b) => (a.code < b.code ? 1 : a.code > b.code ? -1 : 0))
}
