import { createElement } from 'react'
import { iconForSymbol } from './icons'

interface CategoryIconProps {
  iconName: string
  color: string
  /** Circle diameter in px (iOS row: 44). */
  size?: number
}

/** Category icon in a tinted circle (iOS TransactionListRow.categoryIcon). */
export function CategoryIcon({ iconName, color, size = 44 }: CategoryIconProps) {
  return (
    <span
      aria-hidden="true"
      style={{
        width: size,
        height: size,
        borderRadius: '50%',
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        flexShrink: 0,
        color,
        background: `color-mix(in srgb, ${color} 12%, transparent)`,
      }}
    >
      {createElement(iconForSymbol(iconName), { size: Math.round(size * 0.46), strokeWidth: 2.2 })}
    </span>
  )
}
