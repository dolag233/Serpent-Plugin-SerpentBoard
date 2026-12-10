import type { ReactNode } from 'react';

export type SbIconName =
  | 'select'
  | 'hand'
  | 'pen'
  | 'highlighter'
  | 'eraser'
  | 'line'
  | 'rect'
  | 'ellipse'
  | 'text'
  | 'sticky'
  | 'pin'
  | 'frame'
  | 'panel-left-close'
  | 'panel-right-close'
  | 'side-panels'
  | 'bold'
  | 'italic'
  | 'underline'
  | 'text-stroke'
  | 'text-left'
  | 'text-center'
  | 'text-right'
  | 'sidebar'
  | 'library'
  | 'export'
  | 'settings'
  | 'save'
  | 'undo'
  | 'redo'
  | 'search'
  | 'command'
  | 'grip'
  | 'magnet'
  | 'grid-dots'
  | 'grid-lines'
  | 'grid-none'
  | 'minimap'
  | 'plus'
  | 'minus'
  | 'close'
  | 'eye'
  | 'eye-off'
  | 'info'
  | 'flip-h'
  | 'flip-v'
  | 'crop'
  | 'reset-ratio'
  | 'palette'
  | 'grid-arrange'
  | 'masonry'
  | 'align-left'
  | 'align-center'
  | 'align-right'
  | 'align-top'
  | 'align-middle'
  | 'align-bottom'
  | 'dist-h'
  | 'dist-v'
  | 'bring-front'
  | 'send-back'
  | 'lock'
  | 'unlock'
  | 'trash'
  | 'head-none'
  | 'head-arrow'
  | 'head-dot'
  | 'head-diamond'
  | 'line-solid'
  | 'line-dashed-tight'
  | 'line-dashed'
  | 'line-dashed-wide'
  | 'line-dotted'
  | 'line-curve'
  | 'font-size'
  | 'stroke-width'
  | 'opacity'
  | 'fill-color'
  | 'bg-color'
  | 'play'
  | 'pause'
  | 'volume'
  | 'volume-mute'
  | 'repeat'
  | 'audio'
  | 'file'
  | 'image-fallback';

const PATHS: Record<SbIconName, ReactNode> = {
  // Unified Lucide 24x24 geometry matching Serpent src/renderer/Icons.tsx
  select: <path d="M5 3l14 8.2-6.2 1.8L9.6 19 5 3Z" />,
  hand: (
    <>
      <path d="M18 11V6a2 2 0 0 0-2-2 2 2 0 0 0-2 2" />
      <path d="M14 10V4a2 2 0 0 0-2-2 2 2 0 0 0-2 2v6" />
      <path d="M10 10.5V6a2 2 0 0 0-2-2 2 2 0 0 0-2 2v8" />
      <path d="M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.86-5.99-2.34l-3.6-3.6a2 2 0 0 1 2.83-2.82L6 15" />
    </>
  ),
  pen: (
    <>
      <path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z" />
      <path d="m15 5 4 4" />
    </>
  ),
  highlighter: (
    <>
      <path d="m9 11-6 6v3h9l3-3" />
      <path d="m22 12-4.6 4.6a2 2 0 0 1-2.8 0l-5.2-5.2a2 2 0 0 1 0-2.8L14 4" />
    </>
  ),
  eraser: (
    <>
      <path d="m7 21-4.3-4.3c-1-1-1-2.5 0-3.4l9.6-9.6c1-1 2.5-1 3.4 0l5.6 5.6c1 1 1 2.5 0 3.4L13 21" />
      <path d="M22 21H7" />
      <path d="m5 11 9 9" />
    </>
  ),
  line: (
    <>
      <path d="M5 19 19 5" />
      <path d="M12 5h7v7" />
    </>
  ),
  rect: <rect x="4" y="5" width="16" height="14" rx="2" />,
  ellipse: <circle cx="12" cy="12" r="8" />,
  text: (
    <>
      <polyline points="4 7 4 4 20 4 20 7" />
      <line x1="9" y1="20" x2="15" y2="20" />
      <line x1="12" y1="4" x2="12" y2="20" />
    </>
  ),
  sticky: (
    <>
      <path d="M16 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h9l7-7V5a2 2 0 0 0-2-2Z" />
      <path d="M14 21v-5a2 2 0 0 1 2-2h5" />
    </>
  ),
  pin: (
    <>
      <path d="M12 22s7-5.8 7-11.5a7 7 0 1 0-14 0C5 16.2 12 22 12 22Z" />
      <circle cx="12" cy="10.5" r="2.3" />
    </>
  ),
  frame: (
    <>
      <line x1="22" y1="6" x2="2" y2="6" />
      <line x1="22" y1="18" x2="2" y2="18" />
      <line x1="6" y1="2" x2="6" y2="22" />
      <line x1="18" y1="2" x2="18" y2="22" />
    </>
  ),
  'panel-left-close': (
    <>
      <rect width="18" height="18" x="3" y="3" rx="2" />
      <path d="M9 3v18" />
      <path d="m16 15-3-3 3-3" />
    </>
  ),
  'panel-right-close': (
    <>
      <rect width="18" height="18" x="3" y="3" rx="2" />
      <path d="M15 3v18" />
      <path d="m8 9 3 3-3 3" />
    </>
  ),
  bold: <path d="M6 12h9a4 4 0 0 1 0 8H7a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1h7a4 4 0 0 1 0 8" />,
  italic: (
    <>
      <line x1="19" y1="4" x2="10" y2="4" />
      <line x1="14" y1="20" x2="5" y2="20" />
      <line x1="15" y1="4" x2="9" y2="20" />
    </>
  ),
  underline: (
    <>
      <path d="M6 4v6a6 6 0 0 0 12 0V4" />
      <line x1="4" y1="20" x2="20" y2="20" />
    </>
  ),
  'text-stroke': <path d="M4 4h16v4.5h-5.75V20h-4.5V8.5H4V4Z" />,
  'text-left': (
    <>
      <line x1="21" y1="6" x2="3" y2="6" />
      <line x1="15" y1="12" x2="3" y2="12" />
      <line x1="17" y1="18" x2="3" y2="18" />
    </>
  ),
  'text-center': (
    <>
      <line x1="21" y1="6" x2="3" y2="6" />
      <line x1="17" y1="12" x2="7" y2="12" />
      <line x1="19" y1="18" x2="5" y2="18" />
    </>
  ),
  'text-right': (
    <>
      <line x1="21" y1="6" x2="3" y2="6" />
      <line x1="21" y1="12" x2="9" y2="12" />
      <line x1="21" y1="18" x2="7" y2="18" />
    </>
  ),
  sidebar: (
    <>
      <rect width="18" height="18" x="3" y="3" rx="2" />
      <path d="M9 3v18" />
    </>
  ),
  library: (
    <>
      <rect width="7" height="7" x="3" y="3" rx="1" />
      <rect width="7" height="7" x="14" y="3" rx="1" />
      <rect width="7" height="7" x="14" y="14" rx="1" />
      <rect width="7" height="7" x="3" y="14" rx="1" />
    </>
  ),
  export: (
    <>
      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
      <polyline points="17 8 12 3 7 8" />
      <line x1="12" y1="3" x2="12" y2="15" />
    </>
  ),
  // Verbatim Lucide save & undo from Serpent src/renderer/Icons.tsx
  save: (
    <>
      <path d="M15.2 3a2 2 0 0 1 1.4.6l3.8 3.8a2 2 0 0 1 .6 1.4V19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z" />
      <path d="M17 21v-7a1 1 0 0 0-1-1H8a1 1 0 0 0-1 1v7" />
      <path d="M7 3v4a1 1 0 0 0 1 1h7" />
    </>
  ),
  undo: (
    <>
      <path d="M9 7 4 12l5 5" />
      <path d="M4 12h9a7 7 0 0 1 7 7" />
    </>
  ),
  redo: (
    <>
      <path d="m15 7 5 5-5 5" />
      <path d="M20 12h-9a7 7 0 0 0-7 7" />
    </>
  ),
  search: (
    <>
      <circle cx="10.5" cy="10.5" r="6.5" />
      <path d="m16 16 4 4" />
    </>
  ),
  command: (
    <path d="M18 3a3 3 0 0 0-3 3v12a3 3 0 0 0 3 3 3 3 0 0 0 3-3 3 3 0 0 0-3-3H6a3 3 0 0 0-3 3 3 3 0 0 0 3 3 3 3 0 0 0 3-3V6a3 3 0 0 0-3-3 3 3 0 0 0-3 3 3 3 0 0 0 3 3h12a3 3 0 0 0 3-3 3 3 0 0 0-3-3Z" />
  ),
  grip: (
    <>
      <circle cx="9" cy="6" r="1.2" fill="currentColor" stroke="none" />
      <circle cx="15" cy="6" r="1.2" fill="currentColor" stroke="none" />
      <circle cx="9" cy="12" r="1.2" fill="currentColor" stroke="none" />
      <circle cx="15" cy="12" r="1.2" fill="currentColor" stroke="none" />
      <circle cx="9" cy="18" r="1.2" fill="currentColor" stroke="none" />
      <circle cx="15" cy="18" r="1.2" fill="currentColor" stroke="none" />
    </>
  ),
  magnet: (
    <>
      <path d="m6 15-4-4 6.75-6.77a7.79 7.79 0 0 1 11 11L13 22l-4-4 6.39-6.36a2.14 2.14 0 0 0-3-3L6 15" />
      <path d="m5 8 4 4" />
      <path d="m12 15 4 4" />
    </>
  ),
  'grid-dots': (
    <>
      <circle cx="6" cy="6" r="1.2" fill="currentColor" stroke="none" />
      <circle cx="12" cy="6" r="1.2" fill="currentColor" stroke="none" />
      <circle cx="18" cy="6" r="1.2" fill="currentColor" stroke="none" />
      <circle cx="6" cy="12" r="1.2" fill="currentColor" stroke="none" />
      <circle cx="12" cy="12" r="1.2" fill="currentColor" stroke="none" />
      <circle cx="18" cy="12" r="1.2" fill="currentColor" stroke="none" />
      <circle cx="6" cy="18" r="1.2" fill="currentColor" stroke="none" />
      <circle cx="12" cy="18" r="1.2" fill="currentColor" stroke="none" />
      <circle cx="18" cy="18" r="1.2" fill="currentColor" stroke="none" />
    </>
  ),
  'grid-lines': (
    <>
      <rect width="18" height="18" x="3" y="3" rx="2" />
      <path d="M3 9h18M3 15h18M9 3v18M15 3v18" />
    </>
  ),
  'grid-none': (
    <>
      <rect width="18" height="18" x="3" y="3" rx="2" />
    </>
  ),
  minimap: (
    <>
      <rect width="18" height="18" x="3" y="3" rx="2" />
      <rect width="7" height="5" x="12" y="13" rx="1" />
    </>
  ),
  plus: <path d="M12 5v14M5 12h14" />,
  close: <path d="M18 6 6 18M6 6l12 12" />,
  'flip-h': (
    <>
      <path d="m3 7 5 5-5 5V7" />
      <path d="m21 7-5 5 5 5V7" />
      <path d="M12 20v2M12 14v2M12 8v2M12 2v2" />
    </>
  ),
  'flip-v': (
    <>
      <path d="m17 3-5 5-5-5h10" />
      <path d="m17 21-5-5-5 5h10" />
      <path d="M4 12H2M10 12H8M16 12h-2M22 12h-2" />
    </>
  ),
  crop: (
    <>
      <path d="M6 2v14a2 2 0 0 0 2 2h14" />
      <path d="M18 22V8a2 2 0 0 0-2-2H2" />
    </>
  ),
  'reset-ratio': (
    <>
      <rect width="16" height="12" x="4" y="6" rx="2" />
      <path d="M8 10h2v4" />
      <path d="M14 14h2" />
    </>
  ),
  palette: (
    <>
      <circle cx="13.5" cy="6.5" r=".5" fill="currentColor" />
      <circle cx="17.5" cy="10.5" r=".5" fill="currentColor" />
      <circle cx="8.5" cy="7.5" r=".5" fill="currentColor" />
      <circle cx="6.5" cy="12.5" r=".5" fill="currentColor" />
      <path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.926 0 1.648-.746 1.648-1.688 0-.437-.18-.835-.437-1.125-.29-.289-.438-.652-.438-1.125a1.64 1.64 0 0 1 1.668-1.668h1.996c3.051 0 5.555-2.503 5.555-5.554C21.965 6.012 17.461 2 12 2Z" />
    </>
  ),
  'grid-arrange': (
    <>
      <rect width="7" height="7" x="3" y="3" rx="1" />
      <rect width="7" height="7" x="14" y="3" rx="1" />
      <rect width="7" height="7" x="3" y="14" rx="1" />
      <rect width="7" height="7" x="14" y="14" rx="1" />
    </>
  ),
  masonry: (
    <>
      <rect width="7" height="9" x="3" y="3" rx="1" />
      <rect width="7" height="5" x="14" y="3" rx="1" />
      <rect width="7" height="9" x="14" y="12" rx="1" />
      <rect width="7" height="5" x="3" y="16" rx="1" />
    </>
  ),
  'align-left': (
    <>
      <path d="M4 3v18" />
      <rect x="8" y="6" width="11" height="4" rx="1" />
      <rect x="8" y="14" width="7" height="4" rx="1" />
    </>
  ),
  'align-center': (
    <>
      <path d="M12 3v18" />
      <rect x="6" y="6" width="12" height="4" rx="1" />
      <rect x="8" y="14" width="8" height="4" rx="1" />
    </>
  ),
  'align-right': (
    <>
      <path d="M20 3v18" />
      <rect x="5" y="6" width="11" height="4" rx="1" />
      <rect x="9" y="14" width="7" height="4" rx="1" />
    </>
  ),
  'align-top': (
    <>
      <path d="M3 4h18" />
      <rect x="6" y="8" width="4" height="11" rx="1" />
      <rect x="14" y="8" width="4" height="7" rx="1" />
    </>
  ),
  'align-middle': (
    <>
      <path d="M3 12h18" />
      <rect x="6" y="6" width="4" height="12" rx="1" />
      <rect x="14" y="8" width="4" height="8" rx="1" />
    </>
  ),
  'align-bottom': (
    <>
      <path d="M3 20h18" />
      <rect x="6" y="5" width="4" height="11" rx="1" />
      <rect x="14" y="9" width="4" height="7" rx="1" />
    </>
  ),
  'dist-h': (
    <>
      <path d="M4 4v16M20 4v16" />
      <rect x="9" y="6" width="6" height="12" rx="1" />
    </>
  ),
  'dist-v': (
    <>
      <path d="M4 4h16M4 20h16" />
      <rect x="6" y="9" width="12" height="6" rx="1" />
    </>
  ),
  'bring-front': (
    <>
      <rect x="8" y="8" width="12" height="12" rx="2" />
      <path d="M4 16V6a2 2 0 0 1 2-2h10" />
    </>
  ),
  'send-back': (
    <>
      <rect x="4" y="4" width="12" height="12" rx="2" />
      <path d="M20 8v10a2 2 0 0 1-2 2H8" />
    </>
  ),
  lock: (
    <>
      <rect width="14" height="10" x="5" y="11" rx="2" />
      <path d="M8 11V7a4 4 0 0 1 8 0v4" />
    </>
  ),
  unlock: (
    <>
      <rect width="14" height="10" x="5" y="11" rx="2" />
      <path d="M8 11V7a4 4 0 0 1 7.6-1.7" />
    </>
  ),
  trash: (
    <>
      <path d="M3 6h18" />
      <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" />
      <path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
    </>
  ),
  'head-none': <line x1="4" y1="12" x2="20" y2="12" />,
  'head-arrow': (
    <>
      <line x1="4" y1="12" x2="19" y2="12" />
      <polyline points="14 7 19 12 14 17" />
    </>
  ),
  'head-dot': (
    <>
      <line x1="4" y1="12" x2="15" y2="12" />
      <circle cx="17.5" cy="12" r="2.5" fill="currentColor" />
    </>
  ),
  'head-diamond': (
    <>
      <line x1="4" y1="12" x2="14" y2="12" />
      <polygon points="17.5,8.5 21,12 17.5,15.5 14,12" fill="currentColor" stroke="none" />
    </>
  ),
  'line-solid': <line x1="3" y1="12" x2="21" y2="12" />,
  'line-dashed-tight': <line x1="3" y1="12" x2="21" y2="12" strokeDasharray="3 2.5" />,
  'line-dashed': <line x1="3" y1="12" x2="21" y2="12" strokeDasharray="5 4" />,
  'line-dashed-wide': <line x1="3" y1="12" x2="21" y2="12" strokeDasharray="7 6" />,
  'line-dotted': <line x1="3" y1="12" x2="21" y2="12" strokeDasharray="1.5 3.5" strokeLinecap="round" />,
  'line-curve': (
    <>
      <path d="M4 17C8 6 16 6 20 17" />
      <circle cx="12" cy="8.8" r="2" fill="currentColor" stroke="none" />
    </>
  ),
  'image-fallback': (
    <>
      <rect width="18" height="18" x="3" y="3" rx="2" />
      <circle cx="9" cy="9" r="2" />
      <path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21" />
    </>
  ),
  minus: <line x1="5" y1="12" x2="19" y2="12" />,
  eye: (
    <>
      <path d="M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0" />
      <circle cx="12" cy="12" r="3" />
    </>
  ),
  'eye-off': (
    <>
      <path d="M10.733 5.076a10.744 10.744 0 0 1 11.205 6.575 1 1 0 0 1 0 .696 10.747 10.747 0 0 1-1.444 2.49" />
      <path d="M14.084 14.158a3 3 0 0 1-4.242-4.242" />
      <path d="M17.479 17.499a10.75 10.75 0 0 1-15.417-5.151 1 1 0 0 1 0-.696 10.75 10.75 0 0 1 4.446-5.143" />
      <path d="m2 2 20 20" />
    </>
  ),
  info: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 16v-4" />
      <path d="M12 8h.01" />
    </>
  ),
  'font-size': (
    <>
      <path d="M4 20 8.5 6 13 20" />
      <path d="M5.7 15.5h5.6" />
      <path d="M16 11h5" />
      <path d="M18.5 8.5v5" />
    </>
  ),
  'stroke-width': (
    <>
      <path d="M4 6h16" strokeWidth={1.2} />
      <path d="M4 12h16" strokeWidth={2.2} />
      <path d="M4 18h16" strokeWidth={3.4} />
    </>
  ),
  opacity: (
    <>
      <rect x="4" y="4" width="16" height="16" rx="3" />
      <path d="M4 12h16" />
      <path d="M12 4v16" />
      <path d="m6 14 4 4" />
      <path d="m14 6 4 4" />
    </>
  ),
  'fill-color': (
    <>
      <path d="m19 11-8-8-8.6 8.6a2 2 0 0 0 0 2.8l5.2 5.2c.8.8 2 .8 2.8 0L19 11Z" />
      <path d="m5 2 5 5" />
      <path d="M2 13h15" />
      <path d="M22 20a2 2 0 1 1-4 0c0-1.6 1.7-2.4 2-4 .3 1.6 2 2.4 2 4Z" />
    </>
  ),
  'bg-color': (
    <>
      <rect x="3" y="3" width="18" height="18" rx="3" />
      <path d="M7 17 17 7" />
      <path d="M7 11l4-4" />
      <path d="M13 17l4-4" />
    </>
  ),
  play: <polygon points="6 4 20 12 6 20 6 4" />,
  pause: (
    <>
      <rect x="6" y="4" width="4" height="16" rx="1" />
      <rect x="14" y="4" width="4" height="16" rx="1" />
    </>
  ),
  volume: (
    <>
      <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
      <path d="M15.5 8.5a5 5 0 0 1 0 7" />
      <path d="M19 5a10 10 0 0 1 0 14" />
    </>
  ),
  'volume-mute': (
    <>
      <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
      <line x1="22" y1="9" x2="16" y2="15" />
      <line x1="16" y1="9" x2="22" y2="15" />
    </>
  ),
  repeat: (
    <>
      <path d="m17 2 4 4-4 4" />
      <path d="M3 11v-1a4 4 0 0 1 4-4h14" />
      <path d="m7 22-4-4 4-4" />
      <path d="M21 13v1a4 4 0 0 1-4 4H3" />
    </>
  ),
  audio: (
    <>
      <path d="M2 10v4" />
      <path d="M6 6v12" />
      <path d="M10 3v18" />
      <path d="M14 8v8" />
      <path d="M18 5v14" />
      <path d="M22 10v4" />
    </>
  ),
  file: (
    <>
      <path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z" />
      <path d="M14 2v4a2 2 0 0 0 2 2h4" />
    </>
  ),
  'side-panels': (
    <>
      <rect width="18" height="18" x="3" y="3" rx="2" />
      <path d="M8 3v18" />
      <path d="M16 3v18" />
    </>
  ),
  settings: (
    <>
      <path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" />
      <circle cx="12" cy="12" r="3" />
    </>
  ),
};

export function SbIcon({
  name,
  size = 15,
  className,
}: {
  name: SbIconName;
  size?: number;
  className?: string;
}): ReactNode {
  return (
    <svg
      aria-hidden="true"
      className={className}
      fill="none"
      height={size}
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth={1.75}
      viewBox="0 0 24 24"
      width={size}
    >
      {PATHS[name]}
    </svg>
  );
}
