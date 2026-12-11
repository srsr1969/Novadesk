import { useEffect } from 'react'

/** ข้อความแจ้งผลสั้น ๆ มุมขวาล่าง หายเองใน 6 วินาที อ่านออกเสียงด้วย role="status" */
export const Toast = ({ message, onClose }: { message: string | null; onClose: () => void }) => {
  useEffect(() => {
    if (!message) return
    const timer = setTimeout(onClose, 6000)
    return () => clearTimeout(timer)
  }, [message, onClose])

  return (
    <div role="status" aria-live="polite" className="fixed right-6 bottom-6 z-50">
      {message && (
        <p className="rounded-md bg-ink px-4 py-3 font-medium text-surface shadow-lg">{message}</p>
      )}
    </div>
  )
}
