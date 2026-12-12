import { readableOn } from '../domain'

/**
 * Label color for a filled background. User-data hex colors (payment sources, groups, categories) get
 * ink or paper by contrast (readableOn); theme tokens such as var(--accent) / var(--income) are designed
 * to carry var(--on-accent).
 */
export function textOnFill(color: string): string {
  return color.trim().startsWith('#') ? readableOn(color) : 'var(--on-accent)'
}
