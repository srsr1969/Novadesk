import type { EngineerStatus } from '../../db/schema'

const EARTH_RADIUS_KM = 6371
const SPEED_KMH = 30
// ช่างว่างเตรียมตัว 10 นาที ช่างที่ทำงานอื่นอยู่ (busy, en_route, onsite) ต้องปิดงานเดิมก่อน 40 นาที
const PREP_AVAILABLE_MINUTES = 10
const PREP_BUSY_MINUTES = 40

const toRadians = (degrees: number) => (degrees * Math.PI) / 180

/** ระยะทางตามเส้นโค้งผิวโลก (Haversine) หน่วยกิโลเมตร ไม่ปัดเศษ */
export const haversineKm = (lat1: number, lng1: number, lat2: number, lng2: number) => {
  const dLat = toRadians(lat2 - lat1)
  const dLng = toRadians(lng2 - lng1)
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRadians(lat1)) * Math.cos(toRadians(lat2)) * Math.sin(dLng / 2) ** 2
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(a))
}

/** ETA (นาที) = ปัดขึ้น(ระยะทาง ÷ 30 กม./ชม. × 60) + เวลาเตรียมตัว */
export const calcEtaMinutes = ({
  distanceKm,
  engineerStatus
}: {
  distanceKm: number
  engineerStatus: EngineerStatus
}) => {
  // 60 ÷ 30 = 2 นาทีต่อกิโลเมตร คูณก่อนปัดเพื่อไม่ให้เศษทศนิยมของการหารทำให้ปัดเกิน
  const travelMinutes = Math.ceil(distanceKm * (60 / SPEED_KMH))
  const prepMinutes = engineerStatus === 'available' ? PREP_AVAILABLE_MINUTES : PREP_BUSY_MINUTES
  return travelMinutes + prepMinutes
}
