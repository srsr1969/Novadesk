// ตรวจข้อมูล Ticket แบบเดิมก่อนมี Zod (ย้ายมาจาก legacy/ticket-utils.ts)
// ยังไม่มีผู้เรียกใช้ในรีโปนี้ ของใหม่ให้ใช้ Zod ใน ticket-schema.ts
// พฤติกรรมต้องเหมือนโค้ดเดิมทุกประการ (เช็ค truthy และเทียบแบบ == เหมือนเดิม)

const MAX_TITLE_LENGTH = 200

type TicketDraft = {
  title?: string
  customerId?: string
  contractId?: string
  priority?: number
}

// คืนรายการข้อความ Error ว่างเมื่อข้อมูลผ่าน
export function validateTicket(input: unknown): string[] {
  const errors: string[] = []
  if (!input) {
    errors.push('ไม่มีข้อมูล')
    return errors
  }
  const data = input as TicketDraft
  if (!data.title || data.title.trim() == '') errors.push('ต้องระบุเรื่อง')
  if (data.title && data.title.length > MAX_TITLE_LENGTH) {
    errors.push('เรื่องยาวเกิน 200 ตัวอักษร')
  }
  if (!data.customerId) errors.push('ต้องระบุลูกค้า')
  if (!data.contractId) errors.push('ต้องระบุสัญญา')
  if (data.priority == undefined) errors.push('ต้องระบุระดับความสำคัญ')
  else if (data.priority < 1 || data.priority > 4) errors.push('ระดับความสำคัญต้องเป็น 1-4')
  return errors
}
