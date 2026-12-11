import type { ContentfulStatusCode } from 'hono/utils/http-status'
import type { ZodError } from 'zod'

// รูปแบบ Error มาตรฐานของ NovaDesk: { error: { code, message } }
// message เป็นภาษาไทย บอกว่าเกิดอะไรขึ้นและต้องทำอะไรต่อ
export type ErrorBody = { error: { code: string; message: string } }

export class AppError extends Error {
  constructor(
    readonly status: ContentfulStatusCode,
    readonly code: string,
    message: string
  ) {
    super(message)
    this.name = 'AppError'
  }

  toBody(): ErrorBody {
    return { error: { code: this.code, message: this.message } }
  }
}

export const notFound = (message: string) => new AppError(404, 'NOT_FOUND', message)

/** ข้อมูลที่ส่งมาอ่านได้ แต่ทำตามไม่ได้ตามกติกาธุรกิจ เช่น สัญญาสิ้นสุดแล้ว */
export const unprocessable = (code: string, message: string) => new AppError(422, code, message)

/** สถานะปัจจุบันขัดแย้งกับสิ่งที่ขอ เช่น ส่งช่างซ้ำ หรือข้ามขั้นสถานะ */
export const conflict = (code: string, message: string) => new AppError(409, code, message)

export const validationError = (error: ZodError) => {
  const detail = error.issues
    .map((issue) =>
      issue.path.length ? `${issue.path.join('.')}: ${issue.message}` : issue.message
    )
    .join(', ')
  return new AppError(400, 'VALIDATION_ERROR', `ข้อมูลไม่ถูกต้อง ${detail}`)
}
