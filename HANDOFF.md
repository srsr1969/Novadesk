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
