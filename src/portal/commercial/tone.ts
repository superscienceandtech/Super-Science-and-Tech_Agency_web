type Tone = 'neutral' | 'active' | 'done' | 'hold' | 'stop'

const TONES: Record<string, Tone> = {
  SENT: 'active',
  VIEWED: 'active',
  PENDING_SIGNATURE: 'hold',
  ISSUED: 'active',
  PARTIALLY_PAID: 'hold',
  OVERDUE: 'stop',
  PENDING: 'hold',
  ACCEPTED: 'done',
  ACTIVE: 'done',
  PAID: 'done',
  SUCCEEDED: 'done',
  REJECTED: 'stop',
  FAILED: 'stop',
  TERMINATED: 'stop',
  VOID: 'stop',
}

export function commercialTone(status: string): Tone {
  return TONES[status] ?? 'neutral'
}
