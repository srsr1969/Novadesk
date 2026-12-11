import type { ContractTier, Ticket } from '../../db/schema'
import { addBusinessMinutes, BUSINESS_DAY_MINUTES, businessMinutesBetween } from './business-time'
import { formatDuration, type DurationMode } from './sla-format'

// SLA Engine: คำนวณขั้นถัดไป เวลาที่เหลือ และสถานะ SLA ตาม design.md ข้อ 5
// Premium นับตามนาฬิกา 24 ชม. ทุกวัน Standard และ Basic นับเฉพาะเวลาทำการ จ.-ศ. 08:30-17:30 ไม่รวมวันหยุด
// คำขอบริการ (P4) ทุกสัญญา: ขั้นแก้ไขเสร็จอย่างเดียว เป้า 3 วันทำการ

export type SlaStage = 'ack' | 'onsite' | 'resolve'
export type SlaState = 'ok' | 'risk' | 'breach' | 'paused'

export type SlaTicket = Pick<
  Ticket,
  | 'status'
  | 'priority'
  | 'requiresOnsite'
  | 'reportedAt'
  | 'acknowledgedAt'
  | 'onsiteAt'
  | 'pausedReason'
>

export type SlaResult = {
  stage: SlaStage | null
  stageName: string
  state: SlaState
  /** นาทีที่เหลือของขั้นถัดไป (ติดลบเมื่อเกิน) นับตามโหมดของสัญญา */
  remainingMinutes: number
  usedPercent: number
  label: string
  target: string
}

const STAGE_NAMES: Record<SlaStage, string> = {
  ack: 'ตอบรับ',
  onsite: 'ถึงหน้างาน',
  resolve: 'แก้ไขเสร็จ'
}

const HOUR = 60
const DAY = BUSINESS_DAY_MINUTES

type Target = { minutes: number; mode: DurationMode }

// เป้าหมายของแต่ละสัญญา (design.md ข้อ 5) ที่เดียว
const TARGETS: Record<ContractTier, Record<SlaStage, Target>> = {
  premium: {
    ack: { minutes: 15, mode: 'clock' },
    onsite: { minutes: 2 * HOUR, mode: 'clock' },
    resolve: { minutes: 6 * HOUR, mode: 'clock' }
  },
  standard: {
    ack: { minutes: 30, mode: 'business' },
    onsite: { minutes: 4 * HOUR, mode: 'business' },
    resolve: { minutes: DAY, mode: 'business' }
  },
  basic: {
    ack: { minutes: 2 * HOUR, mode: 'business' },
    onsite: { minutes: DAY, mode: 'business' },
    resolve: { minutes: 3 * DAY, mode: 'business' }
  }
}

const SERVICE_REQUEST_TARGET: Target = { minutes: 3 * DAY, mode: 'business' }
const RISK_RATIO = 0.25

export const nextStage = (ticket: SlaTicket): SlaStage | null => {
  if (ticket.status === 'resolved') return null
  if (ticket.priority === 4) return 'resolve'
  if (!ticket.acknowledgedAt) return 'ack'
  if (ticket.requiresOnsite && !ticket.onsiteAt) return 'onsite'
  return 'resolve'
}

const targetFor = (ticket: SlaTicket, tier: ContractTier, stage: SlaStage): Target =>
  ticket.priority === 4 ? SERVICE_REQUEST_TARGET : TARGETS[tier][stage]

const elapsedMinutes = (from: Date, to: Date, mode: DurationMode, holidays: ReadonlySet<string>) =>
  mode === 'business'
    ? businessMinutesBetween(from, to, holidays)
    : (to.getTime() - from.getTime()) / 60_000

export const calcSla = (
  ticket: SlaTicket,
  tier: ContractTier,
  now: Date | string,
  holidays: ReadonlySet<string> = new Set()
): SlaResult => {
  const stage = nextStage(ticket)
  if (!stage) {
    return {
      stage: null,
      stageName: '',
      state: 'ok',
      remainingMinutes: 0,
      usedPercent: 100,
      label: 'แก้ไขแล้ว',
      target: ''
    }
  }

  const target = targetFor(ticket, tier, stage)
  const used = elapsedMinutes(new Date(ticket.reportedAt), new Date(now), target.mode, holidays)
  const remaining = Math.round(target.minutes - used)
  const usedPercent = Math.min(100, Math.max(0, Math.round((used / target.minutes) * 100)))
  const stageName = STAGE_NAMES[stage]

  if (ticket.status === 'waiting_customer') {
    return {
      stage,
      stageName,
      state: 'paused',
      remainingMinutes: remaining,
      usedPercent,
      label: 'หยุดนับ',
      target: ticket.pausedReason || 'รอลูกค้า'
    }
  }

  const state: SlaState =
    remaining <= 0 ? 'breach' : remaining <= target.minutes * RISK_RATIO ? 'risk' : 'ok'
  const verb = remaining <= 0 ? 'เกิน' : 'เหลือ'

  return {
    stage,
    stageName,
    state,
    remainingMinutes: remaining,
    usedPercent,
    label: `${stageName} ${verb} ${formatDuration(remaining, target.mode)}`,
    target: `SLA ${formatDuration(target.minutes, target.mode)}`
  }
}

/** ขั้นที่ Ticket ต้องผ่านทั้งหมด (P4 มีแค่แก้ไขเสร็จ, ถึงหน้างานเฉพาะที่ต้องไปหน้างาน) */
export const requiredStages = (ticket: SlaTicket): SlaStage[] =>
  ticket.priority === 4
    ? ['resolve']
    : ['ack', ...(ticket.requiresOnsite ? (['onsite'] as const) : []), 'resolve']

/** เวลาครบกำหนดของขั้นที่ระบุ นับจากเวลารับแจ้ง (Premium ตามนาฬิกา นอกนั้นตามเวลาทำการ) */
export const stageDueAt = (
  ticket: SlaTicket,
  tier: ContractTier,
  stage: SlaStage,
  holidays: ReadonlySet<string> = new Set()
): Date => {
  const target = targetFor(ticket, tier, stage)
  const reported = new Date(ticket.reportedAt)
  return target.mode === 'business'
    ? addBusinessMinutes(reported, target.minutes, holidays)
    : new Date(reported.getTime() + target.minutes * 60_000)
}

/** เวลาครบกำหนดของขั้นถัดไป (null เมื่อแก้ไขเสร็จแล้ว) */
export const dueAt = (
  ticket: SlaTicket,
  tier: ContractTier,
  holidays: ReadonlySet<string> = new Set()
): Date | null => {
  const stage = nextStage(ticket)
  return stage ? stageDueAt(ticket, tier, stage, holidays) : null
}

const TIER_LABELS: Record<ContractTier, string> = {
  premium: 'Premium',
  standard: 'Standard',
  basic: 'Basic'
}

const TIER_HOURS: Record<ContractTier, string> = {
  premium: '24 ชม. ทุกวัน',
  standard: 'จ.-ศ. 08:30-17:30',
  basic: 'จ.-ศ. 08:30-17:30'
}

/** ตาราง SLA ตามระดับสัญญา สร้างจาก TARGETS ที่เดียว ไม่ซ้ำกับเอกสาร */
export const tierTable = () =>
  (['premium', 'standard', 'basic'] as const).map((tier) => {
    const text = (stage: SlaStage) =>
      formatDuration(TARGETS[tier][stage].minutes, TARGETS[tier][stage].mode)
    return {
      tier,
      tierLabel: TIER_LABELS[tier],
      hours: TIER_HOURS[tier],
      ack: text('ack'),
      onsite: text('onsite'),
      resolve: text('resolve')
    }
  })
