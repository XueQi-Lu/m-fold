import type { Tab } from './types'

// Inset, single-weight outlines stay legible at the sidebar's 18px size.
const glyphs: Record<Tab, { outline: string; dot?: [number, number] }> = {
  accounts: { outline: 'M4.5 3.5h11a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-11a2 2 0 0 1-2-2v-9a2 2 0 0 1 2-2Z M6 12.5a2.5 2.5 0 0 1 5 0 M12.5 8h2.5m-2.5 3.5H15', dot: [8.5, 7.5] },
  windows: { outline: 'M6 3h9a2 2 0 0 1 2 2v7 M3 6h9a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6m0 3.5h11' },
  quota: { outline: 'M3.5 14a7 7 0 1 1 13 0h-13Z M10 11l3-3', dot: [10, 11] },
  projects: { outline: 'M2.5 7V5a1.5 1.5 0 0 1 1.5-1.5h4l2 2h6A1.5 1.5 0 0 1 17.5 7v7.5A1.5 1.5 0 0 1 16 16H4a1.5 1.5 0 0 1-1.5-1.5V7Zm5 4h5' },
  skills: { outline: 'M9 3l1.6 4.4L15 9l-4.4 1.6L9 15l-1.6-4.4L3 9l4.4-1.6L9 3Zm6 9v5m-2.5-2.5h5', dot: [15.5, 3.5] },
  proxies: { outline: 'M7 10h2a4 4 0 0 0 4-4 M7 10h2a4 4 0 0 1 4 4 M7 10a2 2 0 1 1-4 0 2 2 0 0 1 4 0Z M16 4.5a2 2 0 1 1-4 0 2 2 0 0 1 4 0Z M16 15.5a2 2 0 1 1-4 0 2 2 0 0 1 4 0Z' },
  inbox: { outline: 'M3 10l2-5h10l2 5v4.5a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 3 14.5V10Zm0 0h4l1.3 2h3.4l1.3-2h4' },
  settings: { outline: 'M10 3l2 1.1 2.3-.1 1.5 1.5-.1 2.3 1.3 2.2-1.3 2.2.1 2.3-1.5 1.5-2.3-.1L10 17l-2-1.1-2.3.1-1.5-1.5.1-2.3L3 10l1.3-2.2-.1-2.3L5.7 4l2.3.1L10 3Z M12.2 10a2.2 2.2 0 1 1-4.4 0 2.2 2.2 0 0 1 4.4 0Z' },
}

export function NavGlyph({ tab }: { tab: Tab }) {
  const { outline, dot } = glyphs[tab]
  return <svg className="nav-glyph" width="18" height="18" viewBox="0 0 20 20" fill="none"
    stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={outline} />
    {dot && <circle cx={dot[0]} cy={dot[1]} r="1.15" fill="currentColor" stroke="none" />}
  </svg>
}
