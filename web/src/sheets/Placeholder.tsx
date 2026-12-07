import { Hammer } from 'lucide-react'
import type { ReactNode } from 'react'
import styles from './Placeholder.module.css'

interface PlaceholderProps {
  title: string
  description?: string
  children?: ReactNode
}

/** Temporary content for screens that are not built yet. */
export function Placeholder({ title, description = '이 화면은 곧 추가될 예정이에요.', children }: PlaceholderProps) {
  return (
    <div className={styles.placeholder}>
      <span className={styles.icon} aria-hidden="true">
        <Hammer size={22} />
      </span>
      <strong className={styles.title}>{title}</strong>
      <p className={styles.description}>{description}</p>
      {children}
    </div>
  )
}
