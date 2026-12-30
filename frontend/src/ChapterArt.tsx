import type { Tab } from './types'
import { NavGlyph } from './navGlyphs'

export const chapters = {
  accounts: 'ROSTER',
  windows: 'STAGE',
  quota: 'GAUGES',
  projects: 'STUDIO',
  skills: 'LIBRARY',
  proxies: 'ROUTES',
  inbox: 'SIGNALS',
  settings: 'CONTROL',
} satisfies Record<Tab, string>

export function ChapterArt({ tab }: { tab: Tab }) {
  return <span className="chapter-art" aria-hidden="true"><NavGlyph tab={tab} /></span>
}
