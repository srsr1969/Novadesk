// ตัวช่วยเรื่อง Ticket แบบเดิม (Legacy) ตอนนี้เหลือแค่ re-export เพื่อไม่ให้ผู้เรียกใช้เดิมพัง
// โค้ดจริงย้ายไปอยู่ใน src/modules/tickets/ แล้ว ห้ามเพิ่มโค้ดใหม่ในไฟล์นี้
// - format-ticket.ts: ป้ายข้อความ วันที่เวลาแบบไทย และ toTicketRow
// - validate-ticket.ts: validateTicket
// - export-tickets.ts: toCsv และ sortByCodeDesc

export {
  THAI_MONTHS,
  formatThaiDate,
  formatThaiTime,
  priorityLabel,
  statusLabel,
  tierLabel,
  toTicketRow
} from '../modules/tickets/format-ticket'
export { validateTicket } from '../modules/tickets/validate-ticket'
export { sortByCodeDesc, toCsv } from '../modules/tickets/export-tickets'
