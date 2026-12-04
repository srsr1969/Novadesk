import { describe, expect, it } from 'vitest'
import {
  THAI_MONTHS,
  formatThaiDate,
  formatThaiTime,
  priorityLabel,
  sortByCodeDesc,
  statusLabel,
  tierLabel,
  toCsv,
  toTicketRow,
  validateTicket
} from './ticket-utils'

// Characterization Test: บันทึกพฤติกรรมปัจจุบันของ ticket-utils.ts ตามที่เป็นจริง
// กรณีที่ทำเครื่องหมาย "พฤติกรรมเดิม" ดูเหมือนบั๊ก แต่ยังมีผู้เรียกใช้อยู่ จึงบันทึกไว้ตามเดิม
// ห้ามแก้ค่าที่คาดหวังเพื่อให้ "ถูกต้อง" ถ้าจะเปลี่ยนพฤติกรรม ให้ทำในโมดูลใหม่
const now = '2026-12-03T07:00:00.000Z'
const minutesAgo = (m: number) => new Date(Date.parse(now) - m * 60_000).toISOString()

describe('Characterization Test: legacy ticket-utils', () => {
  describe('THAI_MONTHS', () => {
    it('มี 12 เดือนเรียงจาก ม.ค. ถึง ธ.ค.', () => {
      expect(THAI_MONTHS).toHaveLength(12)
      expect(THAI_MONTHS[0]).toBe('ม.ค.')
      expect(THAI_MONTHS[11]).toBe('ธ.ค.')
    })
  })

  describe('statusLabel', () => {
    it('แปลงสถานะที่รู้จักเป็นข้อความไทย', () => {
      expect(statusLabel('new')).toBe('ใหม่')
      expect(statusLabel('acknowledged')).toBe('ตอบรับแล้ว')
      expect(statusLabel('in_progress')).toBe('กำลังแก้ไข')
      expect(statusLabel('en_route')).toBe('ช่างกำลังเดินทาง')
      expect(statusLabel('waiting_customer')).toBe('รอลูกค้า')
      expect(statusLabel('resolved')).toBe('แก้ไขแล้ว')
    })

    it('สถานะที่ไม่รู้จักคืนค่าเดิมกลับไปตรง ๆ', () => {
      // พฤติกรรมเดิม: ไม่แจ้ง Error และไม่มีข้อความสำรอง
      expect(statusLabel('closed')).toBe('closed')
      expect(statusLabel(undefined)).toBeUndefined()
      expect(statusLabel('NEW')).toBe('NEW')
    })
  })

  describe('priorityLabel', () => {
    it('แปลง P1-P4 เป็นข้อความไทย', () => {
      expect(priorityLabel(1)).toBe('P1 วิกฤต')
      expect(priorityLabel(2)).toBe('P2 สูง')
      expect(priorityLabel(3)).toBe('P3 ปานกลาง')
      expect(priorityLabel(4)).toBe('P4 คำขอบริการ')
    })

    it('ยอมรับตัวเลขที่เป็นข้อความ เพราะเทียบแบบ ==', () => {
      // พฤติกรรมเดิม
      expect(priorityLabel('1')).toBe('P1 วิกฤต')
      expect(priorityLabel('4')).toBe('P4 คำขอบริการ')
    })

    it('ค่านอกช่วงต่อ P นำหน้าตรง ๆ', () => {
      // พฤติกรรมเดิม
      expect(priorityLabel(5)).toBe('P5')
      expect(priorityLabel(0)).toBe('P0')
      expect(priorityLabel(undefined)).toBe('Pundefined')
      expect(priorityLabel(null)).toBe('Pnull')
    })
  })

  describe('tierLabel', () => {
    it('แปลงระดับสัญญา', () => {
      expect(tierLabel('premium')).toBe('Premium')
      expect(tierLabel('standard')).toBe('Standard')
      expect(tierLabel('basic')).toBe('Basic')
    })

    it('ค่าที่ไม่รู้จักคืนค่าเดิม และแยกตัวพิมพ์เล็กใหญ่', () => {
      // พฤติกรรมเดิม
      expect(tierLabel('Premium')).toBe('Premium')
      expect(tierLabel('gold')).toBe('gold')
      expect(tierLabel(undefined)).toBeUndefined()
    })
  })

  describe('formatThaiDate', () => {
    it('ค่าว่างคืนข้อความว่าง', () => {
      expect(formatThaiDate('')).toBe('')
      expect(formatThaiDate(null)).toBe('')
      expect(formatThaiDate(undefined)).toBe('')
    })

    it('วันที่ล้วน 10 ตัวอักษรตีความเป็นเวลาไทย แล้วแปลงเป็น พ.ศ.', () => {
      expect(formatThaiDate('2026-09-30')).toBe('30 ก.ย. 2569')
      expect(formatThaiDate('2026-01-01')).toBe('1 ม.ค. 2569')
    })

    it('ISO timestamp แปลงเป็นเวลาไทยก่อนดึงวันที่ ข้ามวันได้', () => {
      expect(formatThaiDate('2026-12-03T07:00:00.000Z')).toBe('3 ธ.ค. 2569')
      expect(formatThaiDate('2026-12-03T20:00:00.000Z')).toBe('4 ธ.ค. 2569')
    })

    it('รับ Date และตัวเลข timestamp ได้', () => {
      expect(formatThaiDate(new Date('2026-12-03T07:00:00.000Z'))).toBe('3 ธ.ค. 2569')
      expect(formatThaiDate(Date.parse('2026-12-03T07:00:00.000Z'))).toBe('3 ธ.ค. 2569')
    })

    it('ค่าที่อ่านเป็นวันที่ไม่ได้ไม่ Error แต่ได้ข้อความขยะ', () => {
      // พฤติกรรมเดิม
      expect(formatThaiDate('not-a-date')).toBe('NaN undefined NaN')
    })
  })

  describe('formatThaiTime', () => {
    it('ค่าว่างคืนข้อความว่าง', () => {
      expect(formatThaiTime('')).toBe('')
      expect(formatThaiTime(null)).toBe('')
      expect(formatThaiTime(undefined)).toBe('')
    })

    it('แปลงเป็นเวลาไทย HH:mm เติมศูนย์นำหน้า', () => {
      expect(formatThaiTime('2026-12-03T07:05:00.000Z')).toBe('14:05')
      expect(formatThaiTime('2026-12-03T17:30:00.000Z')).toBe('00:30')
      expect(formatThaiTime('2026-12-03T02:09:00.000Z')).toBe('09:09')
    })

    it('วันที่ล้วนถูกอ่านเป็น UTC เที่ยงคืน ต่างจาก formatThaiDate', () => {
      // พฤติกรรมเดิม: formatThaiDate ถือเป็นเวลาไทย แต่ฟังก์ชันนี้ถือเป็น UTC
      expect(formatThaiTime('2026-12-03')).toBe('07:00')
    })

    it('ค่าที่อ่านเป็นเวลาไม่ได้ได้ NaN:NaN', () => {
      // พฤติกรรมเดิม
      expect(formatThaiTime('not-a-date')).toBe('NaN:NaN')
    })
  })

  describe('toTicketRow', () => {
    const baseRow = () => ({
      ticket: {
        id: 7,
        code: 'ND-2042',
        title: 'Wi-Fi ล่ม',
        priority: 2,
        status: 'new',
        requiresOnsite: 1,
        reportedAt: minutesAgo(5)
      },
      contract: { id: 3, number: 'MA-2568-031', tier: 'premium' },
      customer: { id: 9, name: 'บริษัท ตัวอย่าง จำกัด', extra: 'ignored' },
      engineer: { id: 4, name: 'วิชัย', initials: 'วช', phone: 'ignored' }
    })

    it('ประกอบแถวพร้อมข้อความไทยและ SLA', () => {
      const row = toTicketRow(baseRow(), now)

      expect(row).toEqual({
        id: 7,
        code: 'ND-2042',
        title: 'Wi-Fi ล่ม',
        priority: 2,
        priorityLabel: 'P2 สูง',
        status: 'new',
        statusLabel: 'ใหม่',
        requiresOnsite: true,
        reportedAt: minutesAgo(5),
        reportedAtText: '3 ธ.ค. 2569 13:55',
        customer: { id: 9, name: 'บริษัท ตัวอย่าง จำกัด' },
        contract: { id: 3, number: 'MA-2568-031', tier: 'premium', tierLabel: 'Premium' },
        engineer: { id: 4, name: 'วิชัย', initials: 'วช' },
        sla: {
          stage: 'ack',
          stageName: 'ตอบรับ',
          state: 'ok',
          remainingMinutes: 10,
          usedPercent: 33,
          label: 'ตอบรับ เหลือ 10 นาที',
          target: 'SLA 15 นาที'
        }
      })
    })

    it('ไม่มีช่างได้ engineer เป็น null', () => {
      expect(toTicketRow({ ...baseRow(), engineer: undefined }, now).engineer).toBeNull()
      expect(toTicketRow({ ...baseRow(), engineer: null }, now).engineer).toBeNull()
      expect(
        toTicketRow({ ...baseRow(), engineer: { id: null, name: null, initials: null } }, now)
          .engineer
      ).toBeNull()
    })

    it('ช่างที่ id เป็น 0 ถือว่าไม่มีช่าง', () => {
      // พฤติกรรมเดิม: เช็คแบบ truthy
      const row = { ...baseRow(), engineer: { id: 0, name: 'x', initials: 'x' } }

      expect(toTicketRow(row, now).engineer).toBeNull()
    })

    it('requiresOnsite แปลงเป็น boolean', () => {
      const off = baseRow()
      off.ticket.requiresOnsite = 0
      const { requiresOnsite: _omit, ...ticketWithout } = baseRow().ticket
      const missing = { ...baseRow(), ticket: ticketWithout }

      expect(toTicketRow(off, now).requiresOnsite).toBe(false)
      expect(toTicketRow(missing, now).requiresOnsite).toBe(false)
    })

    it('SLA ของ Standard นับตามนาฬิกาปกติ ไม่ใช่เวลาทำการ', () => {
      // พฤติกรรมเดิม: ขัดกับ design.md ข้อ 5 (ต้องนับ 08:30-17:30)
      const row = baseRow()
      row.contract.tier = 'standard'

      const result = toTicketRow(row, now)

      expect(result.contract.tierLabel).toBe('Standard')
      expect(result.sla.label).toBe('ตอบรับ เหลือ 25 นาที')
      expect(result.sla.target).toBe('SLA 30 นาที')
    })

    it('Ticket ที่แก้ไขแล้วได้ SLA แบบ resolved', () => {
      const row = baseRow()
      row.ticket.status = 'resolved'

      expect(toTicketRow(row, now).sla).toEqual({
        stage: null,
        stageName: '',
        state: 'ok',
        remainingMinutes: 0,
        usedPercent: 100,
        label: 'แก้ไขแล้ว',
        target: ''
      })
    })

    it('ระดับสัญญาที่ไม่รู้จักโยน TypeError จาก calcSla', () => {
      // พฤติกรรมเดิม: TARGETS[tier] เป็น undefined
      const row = baseRow()
      row.contract.tier = 'gold'

      expect(() => toTicketRow(row, now)).toThrow(TypeError)
    })

    it('ข้อมูลไม่ครบโยน TypeError', () => {
      // พฤติกรรมเดิม: ไม่ตรวจโครงสร้างก่อนใช้
      expect(() => toTicketRow({ ticket: baseRow().ticket, customer: {} }, now)).toThrow(TypeError)
      expect(() => toTicketRow({}, now)).toThrow(TypeError)
    })
  })

  describe('validateTicket', () => {
    const valid = { title: 'Wi-Fi ล่ม', customerId: 1, contractId: 2, priority: 2 }

    it('ข้อมูลครบถ้วนไม่มี Error', () => {
      expect(validateTicket(valid)).toEqual([])
    })

    it('ไม่มีข้อมูลคืน Error เดียวแล้วหยุด', () => {
      expect(validateTicket(null)).toEqual(['ไม่มีข้อมูล'])
      expect(validateTicket(undefined)).toEqual(['ไม่มีข้อมูล'])
    })

    it('ข้อมูลว่างเปล่าได้ Error ครบทุกช่อง เรียงตามลำดับตรวจ', () => {
      expect(validateTicket({})).toEqual([
        'ต้องระบุเรื่อง',
        'ต้องระบุลูกค้า',
        'ต้องระบุสัญญา',
        'ต้องระบุระดับความสำคัญ'
      ])
    })

    it('เรื่องที่เป็นช่องว่างล้วนถือว่าไม่ได้ระบุ', () => {
      expect(validateTicket({ ...valid, title: '   ' })).toEqual(['ต้องระบุเรื่อง'])
    })

    it('เรื่องยาวเกิน 200 ตัวอักษรได้ Error แต่ 200 ผ่าน', () => {
      expect(validateTicket({ ...valid, title: 'ก'.repeat(200) })).toEqual([])
      expect(validateTicket({ ...valid, title: 'ก'.repeat(201) })).toEqual([
        'เรื่องยาวเกิน 200 ตัวอักษร'
      ])
    })

    it('เรื่องที่เป็นช่องว่าง 201 ตัวได้ Error ทั้งสองข้อ', () => {
      // พฤติกรรมเดิม: ความยาวนับก่อน trim
      expect(validateTicket({ ...valid, title: ' '.repeat(201) })).toEqual([
        'ต้องระบุเรื่อง',
        'เรื่องยาวเกิน 200 ตัวอักษร'
      ])
    })

    it('customerId และ contractId เป็น 0 ถือว่าไม่ได้ระบุ', () => {
      // พฤติกรรมเดิม: เช็คแบบ truthy
      expect(validateTicket({ ...valid, customerId: 0, contractId: 0 })).toEqual([
        'ต้องระบุลูกค้า',
        'ต้องระบุสัญญา'
      ])
    })

    it('priority ต้องอยู่ในช่วง 1-4', () => {
      expect(validateTicket({ ...valid, priority: 0 })).toEqual(['ระดับความสำคัญต้องเป็น 1-4'])
      expect(validateTicket({ ...valid, priority: 5 })).toEqual(['ระดับความสำคัญต้องเป็น 1-4'])
      expect(validateTicket({ ...valid, priority: 1 })).toEqual([])
      expect(validateTicket({ ...valid, priority: 4 })).toEqual([])
    })

    it('priority เป็น null ถือว่าไม่ได้ระบุ เพราะเทียบ == undefined', () => {
      // พฤติกรรมเดิม
      expect(validateTicket({ ...valid, priority: null })).toEqual(['ต้องระบุระดับความสำคัญ'])
    })

    it('priority ที่ไม่ใช่ตัวเลขบางแบบผ่านการตรวจ', () => {
      // พฤติกรรมเดิม: 'abc' เทียบแล้วเป็น NaN ทั้งสองฝั่งจึงไม่ Error
      expect(validateTicket({ ...valid, priority: 'abc' })).toEqual([])
      // พฤติกรรมเดิม: ทศนิยมในช่วงผ่าน
      expect(validateTicket({ ...valid, priority: 2.5 })).toEqual([])
      // ข้อความตัวเลขถูกแปลงก่อนเทียบ
      expect(validateTicket({ ...valid, priority: '9' })).toEqual(['ระดับความสำคัญต้องเป็น 1-4'])
    })

    it('title ที่เป็นตัวเลขทำให้ trim พัง', () => {
      // พฤติกรรมเดิม: ไม่ตรวจชนิดของ title
      expect(() => validateTicket({ ...valid, title: 123 })).toThrow(TypeError)
    })
  })

  describe('toCsv', () => {
    const header = 'code,title,customer,contract,tier,priority,status,sla\n'
    const row = (over: Record<string, unknown> = {}) => ({
      code: 'ND-2042',
      title: 'Wi-Fi ล่ม',
      customer: { name: 'บริษัท ตัวอย่าง' },
      contract: { number: 'MA-2568-031', tier: 'premium' },
      priority: 2,
      status: 'new',
      sla: { label: 'ตอบรับ เหลือ 10 นาที' },
      ...over
    })

    it('ไม่มีแถวคืนเฉพาะหัวตาราง', () => {
      expect(toCsv([])).toBe(header)
    })

    it('แต่ละแถวจบด้วย \\n และครอบ title ด้วย "', () => {
      expect(toCsv([row(), row({ code: 'ND-2043' })])).toBe(
        header +
          'ND-2042,"Wi-Fi ล่ม",บริษัท ตัวอย่าง,MA-2568-031,premium,2,new,ตอบรับ เหลือ 10 นาที\n' +
          'ND-2043,"Wi-Fi ล่ม",บริษัท ตัวอย่าง,MA-2568-031,premium,2,new,ตอบรับ เหลือ 10 นาที\n'
      )
    })

    it('เครื่องหมาย " ใน title ถูก escape เป็น ""', () => {
      expect(toCsv([row({ title: 'จอ "ดับ"' })])).toContain(',"จอ ""ดับ""",')
    })

    it('ค่าในคอลัมน์อื่นไม่ถูก escape แม้มีเครื่องหมายจุลภาค', () => {
      // พฤติกรรมเดิม: ชื่อลูกค้าที่มี , ทำให้จำนวนคอลัมน์เพี้ยน
      expect(toCsv([row({ customer: { name: 'ABC, Co.' } })])).toContain(',ABC, Co.,MA-2568-031,')
    })

    it('title ที่เป็น null หรือ undefined กลายเป็นคำว่า null/undefined', () => {
      // พฤติกรรมเดิม
      expect(toCsv([row({ title: null })])).toContain(',"null",')
      expect(toCsv([row({ title: undefined })])).toContain(',"undefined",')
    })

    it('แถวที่ไม่มี customer หรือ sla โยน TypeError', () => {
      expect(() => toCsv([row({ customer: undefined })])).toThrow(TypeError)
      expect(() => toCsv([row({ sla: undefined })])).toThrow(TypeError)
    })
  })

  describe('sortByCodeDesc', () => {
    it('เรียงรหัสจากมากไปน้อย', () => {
      const rows = [{ code: 'ND-1001' }, { code: 'ND-1003' }, { code: 'ND-1002' }]

      expect(sortByCodeDesc(rows).map((r) => r.code)).toEqual(['ND-1003', 'ND-1002', 'ND-1001'])
    })

    it('เรียงในอาร์เรย์เดิมและคืนอาร์เรย์เดิม', () => {
      // พฤติกรรมเดิม: ไม่ copy อาร์เรย์
      const rows = [{ code: 'ND-1' }, { code: 'ND-2' }]
      const result = sortByCodeDesc(rows)

      expect(result).toBe(rows)
      expect(rows.map((r) => r.code)).toEqual(['ND-2', 'ND-1'])
    })

    it('เทียบเป็นข้อความ จึงเรียงรหัสที่ยาวกว่าผิดลำดับ', () => {
      // พฤติกรรมเดิม: 'ND-999' > 'ND-1000' แบบข้อความ ทั้งที่ 1000 ใหม่กว่า
      const rows = [{ code: 'ND-1000' }, { code: 'ND-999' }]

      expect(sortByCodeDesc(rows).map((r) => r.code)).toEqual(['ND-999', 'ND-1000'])
    })

    it('รหัสเท่ากันคงลำดับเดิม และอาร์เรย์ว่างคืนอาร์เรย์ว่าง', () => {
      const a = { code: 'ND-1', n: 1 }
      const b = { code: 'ND-1', n: 2 }

      expect(sortByCodeDesc([a, b])).toEqual([a, b])
      expect(sortByCodeDesc([])).toEqual([])
    })
  })
})
