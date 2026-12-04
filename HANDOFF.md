# HANDOFF: Day 1 รับแจ้งเหตุและค้นหา Ticket (4 ธ.ค. 2569)

แผน: `docs/plans/day1-ticket-intake.md` | สาขา: `feature/ticket-intake` (ยังไม่ commit)

## ทำเสร็จวันนี้
- API AC-1 ถึง AC-4: `POST /api/tickets` (ตรวจสัญญา 422, เวลาไทย), ค้นหา/กรอง `q status tier customerId`, เรียงตาม SLA ที่เหลือ
- แก้บั๊กเลข Ticket (`docs/issues/001`) เรียงตามตัวเลข + retry เมื่อเลขชน (ไม่เกิน 3 ครั้ง)
- UI ขั้น B: ช่องค้นหา (หน่วง 300ms, ปุ่ม `/`), ตัวกรองลูกค้า/ระดับสัญญา, Dialog รับแจ้งเหตุ, แถวตารางตาม Mockup
- `npm test` 104 ข้อ, typecheck, lint, Prettier (โค้ด) ผ่าน ตรวจ UI จริงด้วย Playwright แล้ว

## ไฟล์สำคัญ
- API: `modules/tickets/` (`ticket-service/routes/schema/code.ts`), `lib/thai-date.ts`, `lib/errors.ts` (422)
- เทสต์ใหม่: `ticket-intake.test.ts`, `ticket-search.test.ts` (แก้ `tickets.test.ts` ด้วย)
- Migration ใหม่: `drizzle/0002_common_nicolaos.sql` (`channel` nullable)
- UI: `pages/TicketListPage.tsx`, `components/{TicketTable,TicketFilters,NewTicketDialog,SlaFuse,EngineerCell}.tsx`, `lib/api.ts`
- สำรองไฟล์ก่อนแก้: `C:\dev\novadesk-backup\`

## ยังค้าง
- ยังไม่ commit/push/PR (ต้องให้ทีมรีวิวก่อนรวม)
- ยังไม่ได้ทดสอบ: ปิด API แล้วดูข้อความ Error, คีย์บอร์ดล้วน (Tab/Enter) ทั้ง Dialog
- นอกขอบเขตรอบนี้: แท็บกรอง, ตัวกรองทีม/ช่าง, เมนูซ้ายที่เหลือ, แบ่งหน้า, ส่งช่าง, หน้ารายละเอียด Ticket
- `npm run format:check` เตือน `AGENTS.md`, `CLAUDE.md`, `docs/plans/*.md` (ไฟล์ markdown เดิม ไม่ใช่โค้ด)

## ข้อควรระวังพรุ่งนี้
- ฐานพัฒนามี ND-2045 ที่สร้างตอนทดสอบ UI `npm run db:reset` ลบทิ้งได้ (ลบข้อมูลทั้งฐาน ขออนุญาตก่อน)
- หลังมี Migration ใหม่ต้อง `db:reset` ก่อนรัน ไม่เช่นนั้น API ตอบ 500 (`no such column channel`)
- SLA ของ Standard/Basic ยังนับนาฬิกาปกติ (legacy) ต่างจาก Mockup (design.md 9.5 ต้องมี Unit Test SLA ครบก่อนแสดงจริง) งานวันที่ 3 จะแทนที่ด้วย SLA Engine ใน `modules/sla/` ซึ่งต้องใช้ Plan Mode
- Error จาก Zod มีรูป `ข้อมูลไม่ถูกต้อง field: ข้อความ` Dialog ตัดชื่อ field ออกด้วย regex ถ้าแก้รูปแบบฝั่ง API ต้องแก้ `friendlyMessage` ใน `NewTicketDialog.tsx`
- ใช้ `MSYS_NO_PATHCONV=1 npm run shot -- /tickets` ใน Git Bash ไม่เช่นนั้น `/tickets` ถูกแปลงเป็นพาธ Windows
- หลัง Prettier เขียนไฟล์ Vite บางครั้งอ่านได้ว่างเปล่า (หน้าขาว) แก้ด้วย touch ไฟล์
- ห้ามแก้ `legacy/` และ Migration 0000/0001

## Issue ใหม่จาก Lab 6.2 (พบตอนเขียน Characterization Test ยังไม่แก้ ห้ามแก้ใน Refactor นี้)
พฤติกรรมทั้งหมดถูกบันทึกไว้ใน `apps/api/src/legacy/ticket-utils.test.ts` ด้วย `// พฤติกรรมเดิม` ถ้าแก้พฤติกรรมในอนาคต ต้องแก้เทสต์ให้ตรงกันโดยตั้งใจ ฟังก์ชันอยู่ใน `modules/tickets/` (`format-ticket.ts`, `validate-ticket.ts`, `export-tickets.ts`) และ re-export ผ่าน `legacy/ticket-utils.ts`

| # | ฟังก์ชัน | พฤติกรรมที่ดูเป็นบั๊ก | ผลกระทบ |
|---|---|---|---|
| L-1 | `sortByCodeDesc` | เทียบรหัสเป็นข้อความ `ND-999` มาก่อน `ND-1000` และ `sort` แก้อาร์เรย์เดิม | รากเดียวกับ `docs/issues/001` ไม่มีผู้เรียกในรีโปนี้ แต่สคริปต์ภายนอกอาจใช้ |
| L-2 | `toCsv` | escape เฉพาะ `title` ชื่อลูกค้าที่มี `,` ทำให้คอลัมน์เพี้ยน และไม่กันค่าที่ขึ้นต้นด้วย `=` (CSV injection) | รายงานที่ส่งลูกค้าอาจผิดหรือเปิดสูตรใน Excel สคริปต์ภายนอกเรียกใช้อยู่ ต้องแจ้งเจ้าของก่อนแก้ |
| L-3 | `formatThaiDate` | ข้อมูลเสียได้ `'NaN undefined NaN'` ไม่ตรวจรูปแบบสตริงยาว 10 ตัว | ข้อความ Error สัญญาหมดอายุใน `ticket-service.ts` อาจแสดงข้อความขยะ |
| L-4 | `formatThaiTime` | อ่านวันที่ล้วน (`2026-12-03`) เป็น UTC ได้ `07:00` ต่างจาก `formatThaiDate` ที่ถือเป็นเวลาไทย และข้อมูลเสียได้ `'NaN:NaN'` | สองฟังก์ชันตีความวันที่ไม่ตรงกัน |
| L-5 | `validateTicket` | `priority: 'abc'` ผ่านการตรวจ, `customerId`/`contractId` เป็น 0 ถูกปฏิเสธ, `title` เป็นตัวเลขทำให้ `trim` โยน `TypeError`, ความยาวนับก่อน trim, ข้อความ Error ไม่บอกว่าต้องทำอะไรต่อ | ไม่มีผู้เรียกในรีโปนี้ (น่าจะเป็นโค้ดตาย ของใหม่ใช้ Zod) พิจารณาลบแทนการแก้ |
| L-6 | `priorityLabel`, `tierLabel`, `statusLabel` | เทียบแบบ `==` รับ `'1'` ได้, ค่านอกรายการคืนค่าเดิมหรือได้ `'Pundefined'`/`'Pnull'` | ป้ายผิดแสดงบนหน้าจอโดยไม่มี Error |
| L-7 | `toTicketRow` | ช่างที่ id เป็น 0 ถือว่าไม่มีช่าง, ระดับสัญญาที่ไม่รู้จักหรือข้อมูลไม่ครบโยน `TypeError` ทั้งคำขอ, SLA ของ Standard/Basic นับนาฬิกาปกติ | ข้อสุดท้ายซ้ำกับข้อควรระวัง SLA ด้านบน งานวันที่ 3 จะแทนที่ด้วย SLA Engine |
| L-8 | `THAI_MONTHS`, `formatThaiDate` | ชื่อเดือนและตัวจัดวันที่ซ้ำกับ `lib/thai-date.ts` และ `apps/web/src/lib/api.ts` | แก้ที่หนึ่งแล้วอีกที่ไม่ตามกัน |

ข้อควรระวังเพิ่ม: `toTicketRow`, `validateTicket` และ `priorityLabel` มี Type แบบรับ `unknown` เพื่อให้เทสต์เดิมที่ส่งข้อมูลไม่ครบ typecheck ผ่าน ถ้าแก้พฤติกรรมข้างต้นแล้วเทสต์เปลี่ยน ให้กลับมาทำ Type ให้เข้มขึ้น
