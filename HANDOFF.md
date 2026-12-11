# HANDOFF: Day 3 SLA Engine และหน้า SLA วันนี้ (11 ธ.ค. 2569)

Issue: #9 | แผน: Plan Mode ใน session | สาขา: `feature/sla-alerts` (ฐานจาก `main`)

## ทำเสร็จวันนี้

- SLA Engine ใหม่ใน `apps/api/src/modules/sla/`: เวลาทำการ 08:30-17:30 เวลาไทย, วันหยุดจากตาราง `holidays`, หยุดนับ, P4 (3 วันทำการ ทุกสัญญา), เกณฑ์ใกล้เกิน 25% เป้าหมายต่อสัญญาอยู่ที่เดียวใน `sla-engine.ts`
- คิวงานและรายละเอียด Ticket ใช้ Engine ใหม่แทน `legacy/sla.ts` (ไฟล์ legacy ไม่ถูกแก้ และ `legacy/ticket-utils.ts` ยังใช้ประกอบแถว)
- `GET /api/sla/summary` (กรอง `?tier=`) และ `PATCH /api/sla/alert-rules/:id` เปิดปิดกฎแจ้งเตือน
- Migration ใหม่ `0003_certain_nova.sql` (ตาราง `alert_rules` + seed 4 กฎใน `seedReference`)
- หน้า `/sla` ตาม Mockup 03 + เมนู "SLA วันนี้" ภาพจริง `docs/screenshots/day3-sla-dashboard.png`
- `npm test` 284 ข้อ ผ่าน, `npm run typecheck` ผ่าน

## ไฟล์สำคัญ

- Engine: `modules/sla/{business-time,sla-format,sla-engine,sla-compliance,holiday-service}.ts`
- API: `modules/sla/{sla-routes,sla-service,sla-schema}.ts` ลงทะเบียนใน `app.ts`
- UI: `pages/SlaDashboardPage.tsx`, `components/AlertRuleList.tsx`, `lib/api.ts`
- แก้เทสต์เดิม 3 ข้อใน `tickets/ticket-search.test.ts` (ข้อความ SLA เปลี่ยนเป็นนับเวลาทำการ เช่น "เหลือ 8 ชม. ทำการ")

## ข้อตัดสินใจที่ควรรู้

- P4 ของ Premium นับเวลาทำการ (design.md ระบุ "3 วันทำการ ทุกสัญญา") ต่างจาก legacy ที่นับนาฬิกา และ P4 ไม่มีขั้นตอบรับ
- "ทำได้ตาม SLA 30 วัน" = ทุกขั้นที่เสร็จแล้วไม่เกินกำหนด และขั้นที่ค้างอยู่ยังไม่ถึงกำหนด (หยุดนับไม่นับว่าเกิน) ดู `sla-compliance.ts`
- "จะเกินภายใน 1 ชม." ใช้เวลาที่เหลือของ Engine ตัวเดียวกับแถบ SLA (Premium นาฬิกา, Standard/Basic เวลาทำการ) ไม่เกิน 60 นาทีและยังไม่เกิน
- ลำดับกฎแจ้งเตือนเรียงตาม `rowid` (ลำดับที่ seed)

## ข้อจำกัดที่รู้จากการรีวิว (ยังไม่แก้)

- **หยุดนับยังไม่หักเวลา**: Ticket ที่เป็น `waiting_customer` แสดง "หยุดนับ" แต่เวลาที่ผ่านไปช่วงหยุดยังถูกนับเมื่อกลับมานับต่อ (รวมใน `metSla` และ `stageDueAt`) ต้องมีคอลัมน์เก็บเวลาเริ่มหยุดนับ/นาทีที่หยุดสะสม (Migration ใหม่) และกติกาตอนกลับมานับต่อ
- นาทีเหลือของ Premium (นาฬิกา) กับ Standard/Basic (เวลาทำการ) เทียบกันตรง ๆ ในการเรียงคิวและ "เกินนานที่สุด" ได้ไม่เป๊ะ (พฤติกรรมเดียวกับ legacy)
- "ทำได้ตาม SLA" นับ Ticket ที่ยังเปิดและยังไม่ถึงกำหนดว่าทำได้ (ทำให้อัตราสูงกว่าวัดเฉพาะที่ปิดแล้ว)
- `AlertRuleList` ไม่ซิงก์ค่ากฎกับเซิร์ฟเวอร์ตอนรีเฟรชอัตโนมัติ และเปลี่ยนตัวกรองสัญญาแล้วตัวเลขเก่าค้างจนโหลดเสร็จ

## ยังไม่ได้ทำ (design.md ไม่ระบุพฤติกรรม ต้องถามก่อน)

- ปุ่ม "ออกรายงาน SLA ประจำเดือน", ลิงก์ "แก้ไขกฎ", ช่องค้นหาและปุ่ม "รับแจ้งเหตุ" บนแถบด้านบนของหน้า `/sla`
- ลิงก์ "ส่งช่าง" ในรายการ (ยังไม่มีหน้าส่งช่างบน `main` แถวที่ไม่มีช่างแสดง "ยังไม่มีช่าง")
- บรรทัด "นานที่สุด 3 วัน" ของช่องหยุดนับ: ฐานข้อมูลยังไม่เก็บเวลาที่เริ่มหยุดนับ
- กฎแจ้งเตือนเป็นแค่สวิตช์เก็บค่า ยังไม่มีตัวส่งการแจ้งเตือนจริง (LINE ฯลฯ)
- รายการ "ต้องจัดการก่อน" แสดงทุก Ticket ที่เกินและใกล้เกิน (ไม่จำกัดจำนวน)

## ข้อควรระวังพรุ่งนี้

- หลังดึงสาขานี้ต้อง `npm run db:reset` (มี Migration ใหม่ ไม่เช่นนั้น `/api/sla/summary` ตอบ 500 `no such table: alert_rules`) ลบข้อมูลทั้งฐาน ขออนุญาตก่อน
- `npm run lint` มี Error เดิมใน `.claude/hooks/session-context.mjs` (no-empty) ไม่ใช่จากสาขานี้ CI ยังไม่รัน lint
- Job `review` และ `@claude` บน GitHub ล้มเหลวจนกว่าจะติดตั้ง Claude GitHub App และตั้ง `ANTHROPIC_API_KEY`
- ใน Git Bash ใช้ `MSYS_NO_PATHCONV=1 npm run shot -- /sla`
- ห้ามแก้ `legacy/` และ Migration 0000-0003
