# สเปก: ส่งช่างไปหน้างาน (Dispatch)

สถานะ: ฉบับร่างรอทีมยืนยันหัวข้อ 8 · อ้างอิง `docs/design/design.md` หัวข้อ "รายละเอียด Ticket และการส่งช่าง" · ข้อมูลทั้งหมดเป็นข้อมูลสมมติ

## 1. ขอบเขต

เจ้าหน้าที่หรือหัวหน้าทีมเลือกช่างให้ Ticket ที่ต้องไปหน้างาน ระบบแนะนำช่างเรียงตามเวลาเดินทางถึงหน้างาน (ETA) บอกว่าทัน SLA ขั้น "ถึงหน้างาน" หรือไม่ แล้วติดตามสถานะการส่งช่างจนจบงาน

**นอกขอบเขต**: หน้าจอ UI (ทำแยกตาม Mockup `02-ticket-detail`), การคำนวณ SLA ด้วยเวลาทำการ (ใช้ `calcSla` เดิมไปก่อนตาม AC-4), การอัปเดตตำแหน่งช่างแบบ Real-time

## 2. ข้อมูลที่มีอยู่ (ตรวจจากฐานข้อมูลจริง)

| ตาราง           | ฟิลด์ที่เกี่ยวข้อง                                                                                                                                                                                  |
| --------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `engineers`     | `id`, `name`, `initials`, `team`, `status` (`available`, `busy`, `en_route`, `onsite`, `off`), `lat`, `lng` (ตำแหน่งล่าสุด ไม่เป็น null), `current_site_id` (หน้างานที่กำลังไปหรืออยู่ เป็น null ได้)      |
| `sites`         | `id`, `customer_id`, `name`, `address`, `lat`, `lng`                                                                                                                                         |
| `tickets`       | `code`, `customer_id`, `site_id` (null ได้), `requires_onsite`, `priority`, `status`, `engineer_id`, `reported_at`, `acknowledged_at`, `onsite_at` ไม่มี lat/lng ใช้พิกัดจาก `sites` ผ่าน `site_id` |
| `ticket_events` | `ticket_id`, `kind` (`customer_message`, `reply`, `internal_note`, `system`), `author`, `body`, `created_at`                                                                                 |

## 3. Schema ที่ต้องเพิ่ม: ตาราง `dispatches`

ยังไม่มีตารางนี้ ให้เพิ่มใน `apps/api/src/db/schema.ts` แล้วสร้าง Migration ใหม่ด้วย `npm run db:generate` (ห้ามแก้ Migration เดิม) ตามรูปแบบโมดูลใน `modules/`

| คอลัมน์                                 | ชนิด                                                                            | หมายเหตุ                     |
| ------------------------------------- | ------------------------------------------------------------------------------ | --------------------------- |
| `id`                                  | integer PK autoincrement                                                       |                             |
| `ticket_id`                           | integer NOT NULL → `tickets.id`                                                |                             |
| `engineer_id`                         | text NOT NULL → `engineers.id`                                                 |                             |
| `status`                              | text enum `assigned`, `en_route`, `onsite`, `done` NOT NULL default `assigned` |                             |
| `eta_minutes`                         | integer NOT NULL                                                               | ETA ตอนส่งช่าง (ตามสูตรหัวข้อ 4) |
| `assigned_at`                         | text NOT NULL                                                                  | ISO 8601 UTC                |
| `en_route_at`, `onsite_at`, `done_at` | text null                                                                      | เวลาที่เข้าแต่ละสถานะ           |

- Index: `dispatches_ticket_idx` บน `ticket_id`
- **การส่งช่างที่ยังไม่จบ** = `status <> 'done'` ต่อ Ticket มีได้ครั้งละ 1 รายการ ให้ใช้ Unique partial index `ON dispatches(ticket_id) WHERE status <> 'done'` ป้องกันกรณีส่ง 2 คำขอพร้อมกัน และแปลง Error ชน Unique เป็น 409 `DISPATCH_ALREADY_ACTIVE`
- Export ค่า `DISPATCH_STATUSES` และ Type ไว้ใน `schema.ts` เหมือน enum อื่น

## 4. สูตรคำนวณ

**ระยะทาง (Haversine, รัศมีโลก R = 6371 กม.)**

```
a = sin²(Δφ/2) + cos φ1 · cos φ2 · sin²(Δλ/2)
distanceKm = 2R · asin(√a)
```

**ETA (AC-2)**

```
travelMinutes = ceil(distanceKm ÷ 30 × 60)
prepMinutes   = 10  ถ้าช่างว่าง   |   40  ถ้าช่างกำลังทำงานอื่น
etaMinutes    = travelMinutes + prepMinutes
```

- จุดเริ่ม: ตำแหน่งล่าสุดของช่าง (`engineers.lat/lng`) ยกเว้นกรณี same customer (AC-3) ให้ใช้พิกัดของ `engineers.current_site_id`
- จุดหมาย: พิกัดของ `tickets.site_id`
- "ว่าง" = `status = 'available'` ส่วน `busy` = ทำงานอื่น (สถานะ `en_route`, `onsite` ดูหัวข้อ 8 ข้อ 1)
- ปัดขึ้นเฉพาะเวลาเดินทาง ไม่ปัดระยะทาง ใช้ระยะทางที่ยังไม่ปัดคำนวณ แล้วค่อยปัดเศษ `distanceKm` เป็น 2 ตำแหน่งตอนแสดงผล

### ตัวอย่างที่ 1: ช่างว่าง ลูกค้าคนละราย

Ticket ของเวชธารา ที่หน้างาน อาคารผู้ป่วยนอก (13.7645, 100.5312) ช่าง สุกัญญา กล้าหาญ `available` อยู่ (13.7210, 100.5290)

| ขั้น                | ค่า                                        |
| ----------------- | ----------------------------------------- |
| ระยะทาง Haversine | 4.8428 กม.                                |
| เวลาเดินทาง        | 4.8428 ÷ 30 × 60 = 9.69 → ปัดขึ้น **10 นาที** |
| เวลาเตรียมตัว (ว่าง) | 10 นาที                                    |
| **ETA**           | **20 นาที** `sameCustomer: false`          |

### ตัวอย่างที่ 2: ช่างกำลังเดินทางไปลูกค้ารายเดียวกัน

Ticket ของเวชธารา ที่หน้างาน อาคารอำนวยการ (13.7652, 100.5321) ช่าง วิชัย สายทอง `en_route` ไปอาคารผู้ป่วยนอก (`current_site_id = site-vejthara-opd`) จึงใช้พิกัดอาคารผู้ป่วยนอก (13.7645, 100.5312) เป็นจุดเริ่ม แทนตำแหน่งล่าสุดของช่าง

| ขั้น                      | ค่า                                       |
| ----------------------- | ---------------------------------------- |
| ระยะทาง Haversine       | 0.1245 กม.                               |
| เวลาเดินทาง              | 0.1245 ÷ 30 × 60 = 0.25 → ปัดขึ้น **1 นาที** |
| เวลาเตรียมตัว (ทำงานอื่นอยู่) | 40 นาที                                   |
| **ETA**                 | **41 นาที** `sameCustomer: true`          |

ถ้าขั้น "ถึงหน้างาน" เหลือ 60 นาที: วิชัย (41) ทัน จึงถูกเรียงก่อนสุกัญญา (20) ตาม AC-3 ถ้าเหลือ 30 นาที: วิชัย `fitsSla: false`, `lateByMinutes: 11` จึงไม่ได้สิทธิ์ขึ้นก่อน และเรียงตาม ETA ปกติ (สุกัญญาก่อน)

## 5. Endpoint

รูปแบบ Error ทุกตัว: `{ "error": { "code": "...", "message": "ข้อความภาษาไทย บอกสาเหตุและสิ่งที่ต้องทำต่อ" } }` ตรวจ Path Param และ Body ด้วย Zod ผ่าน `parseOrThrow` และ Error ใช้ `AppError` (เพิ่ม helper `conflict(code, message)` สำหรับ 409 ใน `lib/errors.ts`)

### AC-1, AC-3, AC-4: `GET /api/tickets/:code/engineer-suggestions`

- Path: `code` ตรงรูปแบบ `ND-\d+` (ใช้ `ticketCodeParam` เดิม)
- Request body: ไม่มี
- ช่างที่นำมาแนะนำ: ทุกคนที่ `status <> 'off'`
- การเรียง: (1) ช่างที่ `sameCustomer = true` และ `fitsSla = true` ก่อน (2) ที่เหลือเรียง `etaMinutes` น้อยไปมาก (3) ETA เท่ากันเรียงตาม `engineerId` เพื่อให้ผลคงที่ (ภายในกลุ่ม (1) เรียงตาม ETA เช่นกัน)
- `sameCustomer`: `true` เมื่อ `status` เป็น `en_route` หรือ `onsite` และ `current_site_id` เป็นหน้างานของลูกค้ารายเดียวกับ Ticket (`sites.customer_id = tickets.customer_id`)
- `fitsSla`: `etaMinutes <= remainingMinutes` ของขั้น "ถึงหน้างาน" ถ้าไม่ทัน `lateByMinutes = etaMinutes - remainingMinutes` (จำนวนเต็มบวก) ถ้าทัน `lateByMinutes = 0`
- `remainingMinutes`: เวลาที่เหลือของขั้น "ถึงหน้างาน" จาก `calcSla` เดิม (คำนวณจาก `reported_at` เทียบ Target ของระดับสัญญา แบบนาฬิกาธรรมดา ยังไม่นับเวลาทำการ) ใช้เป็นค่าเดียวกันกับ `remainingMinutes` ในผลลัพธ์ ถ้า `acknowledged_at`/ขั้นปัจจุบันไม่ใช่ "ถึงหน้างาน" ดูหัวข้อ 8 ข้อ 5

**Response 200**

```json
{
  "ticket": { "code": "ND-2040", "siteId": "site-vejthara-admin", "requiresOnsite": true },
  "remainingMinutes": 60,
  "items": [
    {
      "engineerId": "eng-wichai",
      "name": "วิชัย สายทอง",
      "initials": "วส",
      "team": "network",
      "status": "en_route",
      "etaMinutes": 41,
      "distanceKm": 0.12,
      "sameCustomer": true,
      "fitsSla": true,
      "lateByMinutes": 0,
      "currentSite": { "id": "site-vejthara-opd", "name": "อาคารผู้ป่วยนอก" }
    },
    {
      "engineerId": "eng-sukanya",
      "name": "สุกัญญา กล้าหาญ",
      "initials": "สก",
      "team": "network",
      "status": "available",
      "etaMinutes": 20,
      "distanceKm": 4.84,
      "sameCustomer": false,
      "fitsSla": true,
      "lateByMinutes": 0,
      "currentSite": null
    }
  ]
}
```

(`distanceKm` ในรายการ same customer คือระยะจากหน้างานที่ช่างอยู่ ไม่ใช่จากตำแหน่งล่าสุดของช่าง)

| HTTP | code                  | เมื่อ                                   |
| ---- | --------------------- | ------------------------------------- |
| 400  | `VALIDATION_ERROR`    | เลข Ticket ผิดรูปแบบ                    |
| 404  | `NOT_FOUND`           | ไม่พบ Ticket                           |
| 422  | `ONSITE_NOT_REQUIRED` | Ticket ไม่ได้ระบุ "ต้องไปหน้างาน"          |
| 422  | `SITE_REQUIRED`       | Ticket ไม่มี `site_id` จึงคำนวณ ETA ไม่ได้ |

### AC-5: `POST /api/tickets/:code/dispatches`

- Request body: `{ "engineerId": "eng-wichai" }` (`engineerId` ข้อความไม่ว่าง)
- ลำดับตรวจ: Path/Body (400) → ไม่พบ Ticket (404) → `requires_onsite` เป็น false (422 `ONSITE_NOT_REQUIRED`) → มี dispatch ที่ `status <> 'done'` อยู่แล้ว (409 `DISPATCH_ALREADY_ACTIVE`) → ไม่พบช่าง (422 `ENGINEER_NOT_FOUND`) → ช่าง `off` (422 `ENGINEER_OFF`) → ไม่มีหน้างาน (422 `SITE_REQUIRED`)
- ทำงานใน Transaction เดียว: สร้าง `dispatches` (`status = 'assigned'`, `eta_minutes` คำนวณด้วยสูตรเดียวกับ AC-1, `assigned_at` = เวลาปัจจุบัน) และสร้าง `ticket_events` (ดูหัวข้อ 6)

**Response 201**

```json
{
  "id": 1,
  "ticketCode": "ND-2040",
  "engineerId": "eng-wichai",
  "engineerName": "วิชัย สายทอง",
  "status": "assigned",
  "etaMinutes": 41,
  "assignedAt": "2026-12-11T03:00:00.000Z",
  "enRouteAt": null,
  "onsiteAt": null,
  "doneAt": null
}
```

| HTTP | code                               | ตัวอย่างข้อความ                                                                                 |
| ---- | ---------------------------------- | -------------------------------------------------------------------------------------------- |
| 400  | `VALIDATION_ERROR`, `INVALID_JSON` | ข้อมูลไม่ถูกต้อง ต้องเลือกช่าง                                                                       |
| 404  | `NOT_FOUND`                        | ไม่พบ Ticket ND-9999 ตรวจเลข Ticket อีกครั้ง                                                     |
| 422  | `ONSITE_NOT_REQUIRED`              | ส่งช่างไม่ได้ ND-2040 ไม่ได้ระบุว่าต้องไปหน้างาน ให้แก้ Ticket ให้ระบุ "ต้องไปหน้างาน" ก่อน หรือแก้ไขจากระยะไกล |
| 409  | `DISPATCH_ALREADY_ACTIVE`          | ส่งช่างไม่ได้ ND-2040 มีช่างที่ส่งไปแล้วและยังไม่จบงาน รอให้งานเดิมจบ (สถานะ done) ก่อนส่งช่างคนใหม่           |
| 422  | `ENGINEER_NOT_FOUND`               | ไม่พบช่างรหัสนี้ เลือกช่างจากรายการแนะนำอีกครั้ง                                                       |
| 422  | `ENGINEER_OFF`                     | ส่งช่างไม่ได้ ช่างไม่ได้เข้างาน เลือกช่างคนอื่น                                                          |
| 422  | `SITE_REQUIRED`                    | ส่งช่างไม่ได้ Ticket ยังไม่ระบุหน้างาน ระบุหน้างานก่อน                                                  |

### AC-6: `PATCH /api/dispatches/:id`

- Path: `id` เป็นจำนวนเต็มบวก (Zod `z.coerce.number().int().positive()`)
- Request body: `{ "status": "en_route" }` (`status` ต้องเป็นหนึ่งใน `assigned`, `en_route`, `onsite`, `done`)
- การเปลี่ยนที่ทำได้: `assigned → en_route → onsite → done` ทีละขั้นเท่านั้น การข้ามขั้น ย้อนกลับ หรือส่งสถานะเดิมซ้ำ ตอบ 409 `INVALID_TRANSITION`
- บันทึกเวลาเข้าสถานะนั้นลงคอลัมน์ `en_route_at`, `onsite_at`, `done_at` ตามสถานะใหม่
- เมื่อเป็น `onsite`: บันทึก `tickets.onsite_at` = เวลาปัจจุบัน (ไม่เขียนทับถ้ามีค่าอยู่แล้ว ดูหัวข้อ 8 ข้อ 6)
- ทุกการเปลี่ยนสถานะ สร้าง `ticket_events` 1 รายการ (ดูหัวข้อ 6) และอัปเดต `dispatches` ใน Transaction เดียวกัน

**Response 200**: รูปแบบเดียวกับ Response ของ POST โดย `status` และเวลาของขั้นนั้นถูกเติมแล้ว

| HTTP | code                               | ตัวอย่างข้อความ                                                    |
| ---- | ---------------------------------- | --------------------------------------------------------------- |
| 400  | `VALIDATION_ERROR`, `INVALID_JSON` | ข้อมูลไม่ถูกต้อง สถานะต้องเป็น assigned, en_route, onsite หรือ done     |
| 404  | `NOT_FOUND`                        | ไม่พบการส่งช่างรหัส 99 ตรวจรหัสอีกครั้ง                                 |
| 409  | `INVALID_TRANSITION`               | เปลี่ยนสถานะไม่ได้ จาก assigned เป็น onsite ต้องเปลี่ยนเป็น en_route ก่อน |

## 6. เหตุการณ์ใน `ticket_events`

ทุกเหตุการณ์: `kind = 'system'`, `author = 'ระบบ'`, `created_at` = เวลาเดียวกับที่บันทึกสถานะ ใช้คำเดียวกับ Toast ตาม design.md หัวข้อ 7

| เมื่อ           | `body`                       |
| ------------- | ---------------------------- |
| POST dispatch | `ส่งวิชัยไปหน้างาน (ETA 41 นาที)` |
| → `en_route`  | `วิชัยออกเดินทางไปหน้างาน`       |
| → `onsite`    | `วิชัยถึงหน้างานแล้ว`             |
| → `done`      | `วิชัยแก้ไขเสร็จแล้ว`             |

ใช้ชื่อต้นของช่าง (ตัดนามสกุล) ตามตัวอย่างในเอกสารออกแบบ

## 7. Test plan (Vitest, `app.request()` + SQLite in-memory)

ส่งต่อให้ agent `test-writer` เขียนก่อนมี Implementation เทสต์ ETA ให้แยกเป็น Unit Test ของฟังก์ชันคำนวณล้วน (Haversine, ETA) ที่ไม่แตะฐานข้อมูล

| AC   | เคสที่ต้องมี                                                                                                                                                                        |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| AC-1 | ไม่มีช่าง `off` ในผลลัพธ์, เรียง ETA น้อยไปมาก, Ticket ไม่ต้องไปหน้างาน → 422, ไม่พบ Ticket → 404, เลข Ticket ผิดรูปแบบ → 400                                                                |
| AC-2 | ตัวอย่าง 1 → 20 นาที, ตัวอย่าง 2 → 41 นาที, ระยะ 0 กม. → เวลาเดินทาง 0 + เตรียมตัว, ขอบการปัดขึ้น (ระยะที่ได้ 10.0 นาทีพอดี ไม่ปัดเป็น 11)                                                          |
| AC-3 | `sameCustomer: true` เฉพาะ `en_route`/`onsite` ที่ `current_site_id` เป็นลูกค้ารายเดียวกัน, ขึ้นก่อนเมื่อทัน SLA, ไม่ขึ้นก่อนเมื่อไม่ทัน, ช่างว่างที่ไม่มี `current_site_id` ใช้ตำแหน่งล่าสุด                  |
| AC-4 | `fitsSla: true` เมื่อ ETA = remaining พอดี, `lateByMinutes` ถูกต้องเมื่อเกิน, remaining ≤ 0 ทุกคนไม่ทัน                                                                                    |
| AC-5 | ส่งได้ 201 และมี event, Ticket ไม่ต้องไปหน้างาน → 422 `ONSITE_NOT_REQUIRED`, ส่งซ้ำขณะยังไม่จบ → 409 `DISPATCH_ALREADY_ACTIVE`, ส่งใหม่ได้หลังงานเดิม `done`, ช่าง `off` → 422                  |
| AC-6 | เดินครบ 4 ขั้นสำเร็จ, ข้ามขั้น/ย้อนกลับ/สถานะเดิม → 409 `INVALID_TRANSITION` (และข้อมูลไม่เปลี่ยน), `onsite` เขียน `tickets.onsite_at`, ทุกขั้นมี `ticket_events` เพิ่ม 1 รายการ, ไม่พบ dispatch → 404 |

## 8. คำถามที่ต้องยืนยันก่อน Implement

AC ไม่ได้ระบุไว้ ห้ามเดาเอง (design.md หัวข้อ 9 ข้อ 7) ค่าที่สมมติไว้ชั่วคราวในสเปกนี้ระบุในวงเล็บ

1. ช่างสถานะ `en_route` และ `onsite` นับเป็น "ทำงานอื่น" (เตรียมตัว 40 นาที) หรือไม่ (สมมติว่านับ ตัวอย่างที่ 2 จึงได้ 41 นาที)
2. ตอนส่งช่าง (POST) ต้องอัปเดต `tickets.engineer_id`, `tickets.status` เป็น `en_route`, และ `engineers.status`/`current_site_id` ด้วยหรือไม่ (AC-5 ระบุแค่สร้าง dispatch: สเปกนี้ยังไม่แตะคอลัมน์เหล่านั้น)
3. เมื่อ dispatch เป็น `done` ต้องคืนช่างเป็น `available` หรือปิด/เปลี่ยนสถานะ Ticket หรือไม่ (ยังไม่ทำ)
4. ส่งช่างสถานะ `off` ผ่าน POST ได้หรือไม่ (สมมติว่าไม่ได้ ตอบ 422 `ENGINEER_OFF`)
5. `remainingMinutes` เมื่อขั้นปัจจุบันของ Ticket ไม่ใช่ "ถึงหน้างาน" (เช่น ยังไม่ตอบรับ ทำให้ `calcSla` คืนขั้น "ตอบรับ") จะใช้เวลาเหลือของขั้น "ถึงหน้างาน" คำนวณเองจาก `reported_at` และ Target ของสัญญา หรือไม่ (ต้องให้ทีมตัดสิน เพราะ `calcSla` เดิมคืนเฉพาะขั้นถัดไป)
6. ถ้า `tickets.onsite_at` มีค่าอยู่แล้ว (เช่น ส่งช่างครั้งที่ 2) จะเขียนทับหรือเก็บค่าแรก (สมมติว่าเก็บค่าแรก)
7. Ticket ที่ `status = 'resolved'` ส่งช่างได้หรือไม่ (ยังไม่กำหนด Error)
