import type { Safety } from '../api/types'

export const SAFETY_STYLE: Record<Safety, { cell: string; label: string }> = {
  safe: { cell: 'bg-[#51B687] border-[#51B687]', label: 'Safe' },
  unsafe: { cell: 'bg-[#E5484D] border-[#E5484D]', label: 'Unsafe' },
  unknown: { cell: 'bg-white border-slate-300', label: 'Cannot confirm safe' },
}