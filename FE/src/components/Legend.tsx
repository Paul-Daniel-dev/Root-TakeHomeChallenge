import { WrenchIcon } from './WrenchIcon'
import { SAFETY_STYLE } from './safety'

export function Legend() {
  return (
    <ul className="flex flex-wrap gap-x-6 gap-y-2 text-sm text-slate-600">
      {(['safe', 'unsafe', 'unknown'] as const).map((safety) => (
        <li key={safety} className="flex items-center gap-2">
          <span className={`inline-block h-4 w-4 rounded-sm border ${SAFETY_STYLE[safety].cell}`} />
          {SAFETY_STYLE[safety].label}
        </li>
      ))}
      <li className="flex items-center gap-2">
        <WrenchIcon className="h-4 w-4" />
        Needs maintenance
      </li>
    </ul>
  )
}