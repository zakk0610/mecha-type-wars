// Heroic Cel-Shaded Mecha Cockpit SVG Icon System (v4.4)
// Crisp 24x24 vector icons with bold ink outlines (#0f172a), 2-tone cel fills,
// and specular highlights. Zero CSS <g> animations or filters for 60/120Hz fluidity.

const INK = '#0f172a';

const ICON_BODY = {
  // Brand & Mecha Helmets
  brand: `
    <path d="M4.5 13.5C4.5 7.8 7.8 4.2 12 4.2s7.5 3.6 7.5 9.3l-1.4 4.8-3.1 1.7H9l-3.1-1.7-1.4-4.8z" fill="#2563eb" stroke="${INK}" stroke-width="1.7" stroke-linejoin="round"/>
    <path d="M6.2 8.2C7.6 5.8 9.6 4.7 12 4.7c2.4 0 4.4 1.1 5.8 3.5l-1.5 1.1H7.7L6.2 8.2z" fill="#60a5fa"/>
    <path d="M10.6 2.5h2.8l.9 3.1-2.3 1.4-2.3-1.4.9-3.1z" fill="#facc15" stroke="${INK}" stroke-width="1.5" stroke-linejoin="round"/>
    <path d="M2.2 11.2l2.3-1v5.6l-2.3-1v-3.6zm19.6 0l-2.3-1v5.6l2.3-1v-3.6z" fill="#94a3b8" stroke="${INK}" stroke-width="1.5" stroke-linejoin="round"/>
    <path d="M6.6 10.6h10.8l-.9 4.2-4.5 1.3-4.5-1.3-.9-4.2z" fill="#ff9f1c" stroke="${INK}" stroke-width="1.6" stroke-linejoin="round"/>
    <path d="M8 11.7h4.2l-1.2 1.8H7.6l.4-1.8z" fill="#fef08a"/>
    <path d="M8.4 16.8h7.2l-1.1 2.9H9.5l-1.1-2.9z" fill="#e2e8f0" stroke="${INK}" stroke-width="1.4" stroke-linejoin="round"/>
  `,

  mecha: `
    <path d="M5 13c0-5 3-8.2 7-8.2s7 3.2 7 8.2l-1.3 4.8-3 1.7H9.3l-3-1.7L5 13z" fill="#38bdf8" stroke="${INK}" stroke-width="1.7" stroke-linejoin="round"/>
    <path d="M10.5 3.1h3l.7 2.6-2.2 1.1-2.2-1.1.7-2.6z" fill="#facc15" stroke="${INK}" stroke-width="1.4" stroke-linejoin="round"/>
    <path d="M2.8 11.2l2.2-.8v4.8l-2.2-.8v-3.2zm18.4 0l-2.2-.8v4.8l2.2-.8v-3.2z" fill="#cbd5e1" stroke="${INK}" stroke-width="1.4" stroke-linejoin="round"/>
    <path d="M7.1 10.5h9.8l-.9 3.8-4 1.1-4-1.1-.9-3.8z" fill="#fef08a" stroke="${INK}" stroke-width="1.5" stroke-linejoin="round"/>
    <path d="M8.4 11.4h3.4l-1 1.4H8.1l.3-1.4z" fill="#ffffff"/>
    <path d="M9 16.5h6l-.9 2.6H9.9L9 16.5z" fill="#e2e8f0" stroke="${INK}" stroke-width="1.3" stroke-linejoin="round"/>
  `,

  pilot: `
    <path d="M4.5 13.4a7.5 7.5 0 0 1 15 0v2.6c0 2.1-1.7 3.8-3.8 3.8H8.3A3.8 3.8 0 0 1 4.5 16v-2.6z" fill="#e2e8f0" stroke="${INK}" stroke-width="1.7" stroke-linejoin="round"/>
    <path d="M6.8 6.4A7.3 7.3 0 0 1 17.2 6.4L15.4 8.5H8.6L6.8 6.4z" fill="#3b82f6" stroke="${INK}" stroke-width="1.3" stroke-linejoin="round"/>
    <rect x="6.6" y="9.8" width="10.8" height="5.8" rx="2.6" fill="#0ea5e9" stroke="${INK}" stroke-width="1.5"/>
    <path d="M8.5 11.3h4.2l-1.3 1.7H8.1l.4-1.7z" fill="#bae6fd"/>
    <path d="M2.8 11.5h2v4.5h-2a1 1 0 0 1-1-1v-2.5a1 1 0 0 1 1-1zm16.4 0h2a1 1 0 0 1 1 1V15a1 1 0 0 1-1 1h-2v-4.5z" fill="#facc15" stroke="${INK}" stroke-width="1.4"/>
  `,

  // Currency, Stars & Progression
  gold: `
    <polygon points="8.5,3 15.5,3 21,8.5 21,15.5 15.5,21 8.5,21 3,15.5 3,8.5" fill="#f59e0b" stroke="${INK}" stroke-width="1.7" stroke-linejoin="round"/>
    <polygon points="9.2,5.3 14.8,5.3 18.7,9.2 18.7,14.8 14.8,18.7 9.2,18.7 5.3,14.8 5.3,9.2" fill="#facc15" stroke="#b45309" stroke-width="1.1"/>
    <path d="M8.2 6.2L15.8 6.2L11.5 10.5L6.4 10.5Z" fill="#fef9c3" opacity="0.8"/>
    <polygon points="12,8.1 13.2,10.7 16,11.1 14,13 14.5,15.8 12,14.4 9.5,15.8 10,13 8,11.1 10.8,10.7" fill="#fffbeb" stroke="#b45309" stroke-width="0.9" stroke-linejoin="round"/>
  `,

  star: `
    <polygon points="12,2.5 14.9,8.4 21.4,9.3 16.7,13.9 17.8,20.4 12,17.3 6.2,20.4 7.3,13.9 2.6,9.3 9.1,8.4" fill="#facc15" stroke="${INK}" stroke-width="1.7" stroke-linejoin="round"/>
    <polygon points="12,4.6 13.9,8.9 18.8,9.6 12,12.2 12,4.6" fill="#fef9c3" opacity="0.85"/>
    <polygon points="12,12.2 16.7,13.9 17.4,19.4 12,16.7" fill="#d97706" opacity="0.55"/>
  `,

  star_empty: `
    <polygon points="12,2.8 14.8,8.5 21.1,9.4 16.5,13.9 17.6,20.1 12,17.1 6.4,20.1 7.5,13.9 2.9,9.4 9.2,8.5" fill="#1e293b" stroke="#64748b" stroke-width="1.7" stroke-linejoin="round"/>
    <polygon points="12,6.2 13.5,9.4 17,9.9 14.5,12.4 15.1,15.9 12,14.2 8.9,15.9 9.5,12.4 7,9.9 10.5,9.4" fill="#0f172a" opacity="0.75"/>
  `,

  star_burst: `
    <polygon points="12,2 14.3,7.9 20.5,6.5 16.7,11.8 21.5,16.1 15.2,16.2 14.1,22 10.7,16.9 4.5,18.2 7.8,12.8 3.2,8.4 9.4,8.3" fill="#facc15" stroke="${INK}" stroke-width="1.6" stroke-linejoin="round"/>
    <circle cx="12" cy="12" r="3.4" fill="#fffbeb" stroke="#d97706" stroke-width="1.1"/>
  `,

  crown: `
    <path d="M3.2 18.2L4.6 7.5l4.4 4.1L12 5.2l3 6.4 4.4-4.1 1.4 10.7H3.2z" fill="#c026d3" stroke="${INK}" stroke-width="1.7" stroke-linejoin="round"/>
    <path d="M4.2 17.8h15.6v2.2H4.2z" fill="#facc15" stroke="${INK}" stroke-width="1.4" stroke-linejoin="round"/>
    <polygon points="12,9.2 13.8,12.6 12,15.2 10.2,12.6" fill="#fde047" stroke="${INK}" stroke-width="1.1"/>
    <circle cx="4.8" cy="6.6" r="1.5" fill="#fde047" stroke="${INK}" stroke-width="1.1"/>
    <circle cx="12" cy="4.4" r="1.7" fill="#fde047" stroke="${INK}" stroke-width="1.1"/>
    <circle cx="19.2" cy="6.6" r="1.5" fill="#fde047" stroke="${INK}" stroke-width="1.1"/>
  `,

  // Audio & Controls
  switch: `
    <path d="M4 9.2h12.2l-2.6-2.8 2-2 6 6-6 6-2-2 2.6-2.8H4V9.2z" fill="#38bdf8" stroke="${INK}" stroke-width="1.4" stroke-linejoin="round" transform="translate(-1,-1.5) scale(0.95)"/>
    <path d="M20 14.8H7.8l2.6 2.8-2 2-6-6 6-6 2 2-2.6 2.8H20v2.4z" fill="#fde047" stroke="${INK}" stroke-width="1.4" stroke-linejoin="round" transform="translate(1,1.5) scale(0.95)"/>
  `,

  bgm: `
    <path d="M9.5 17.5V6.2l10.2-2.2v11.3" fill="none" stroke="${INK}" stroke-width="4.2" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M9.5 17.5V6.2l10.2-2.2v11.3" fill="none" stroke="#38bdf8" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M9.5 9.2l10.2-2.2" fill="none" stroke="#bae6fd" stroke-width="1.6"/>
    <ellipse cx="7.4" cy="17.8" rx="3.1" ry="2.3" fill="#facc15" stroke="${INK}" stroke-width="1.5"/>
    <ellipse cx="17.6" cy="15.8" rx="3.1" ry="2.3" fill="#facc15" stroke="${INK}" stroke-width="1.5"/>
  `,

  sound_on: `
    <path d="M3.5 9.2h4.2l5.3-4.4v14.4l-5.3-4.4H3.5z" fill="#38bdf8" stroke="${INK}" stroke-width="1.6" stroke-linejoin="round"/>
    <path d="M7.7 9.2l4-3.2v4.8H7.7z" fill="#bae6fd"/>
    <path d="M16 8.5a5 5 0 0 1 0 7M18.6 5.8a8.8 8.8 0 0 1 0 12.4" fill="none" stroke="#facc15" stroke-width="2.1" stroke-linecap="round"/>
  `,

  sound_off: `
    <path d="M3.5 9.2h4.2l5.3-4.4v14.4l-5.3-4.4H3.5z" fill="#64748b" stroke="${INK}" stroke-width="1.6" stroke-linejoin="round"/>
    <path d="M15.8 9.2l5.4 5.4M21.2 9.2l-5.4 5.4" stroke="#ef4444" stroke-width="2.3" stroke-linecap="round"/>
  `,

  tts_on: `
    <path d="M3.5 5.2h13.5a2.5 2.5 0 0 1 2.5 2.5v6.8a2.5 2.5 0 0 1-2.5 2.5h-6.8L5.6 20.5V17H3.5A1.5 1.5 0 0 1 2 15.5V6.7a1.5 1.5 0 0 1 1.5-1.5z" fill="#38bdf8" stroke="${INK}" stroke-width="1.6" stroke-linejoin="round"/>
    <path d="M6.4 11h1.5m2.4-2.3v4.6m2.7-3.4v2.2m2.6-1.1h.1" stroke="#fef08a" stroke-width="2.1" stroke-linecap="round"/>
  `,

  tts_off: `
    <path d="M3.5 5.2h13.5a2.5 2.5 0 0 1 2.5 2.5v6.8a2.5 2.5 0 0 1-2.5 2.5h-6.8L5.6 20.5V17H3.5A1.5 1.5 0 0 1 2 15.5V6.7a1.5 1.5 0 0 1 1.5-1.5z" fill="#64748b" stroke="${INK}" stroke-width="1.6" stroke-linejoin="round"/>
    <path d="M7.5 8.8l6.2 4.8M13.7 8.8l-6.2 4.8" stroke="#f87171" stroke-width="2.1" stroke-linecap="round"/>
  `,

  // Navigation Tabs
  map: `
    <polygon points="2.8,6.2 8.8,3.8 15.2,6.2 21.2,3.8 21.2,17.8 15.2,20.2 8.8,17.8 2.8,20.2" fill="#0ea5e9" stroke="${INK}" stroke-width="1.6" stroke-linejoin="round"/>
    <polygon points="8.8,3.8 15.2,6.2 15.2,20.2 8.8,17.8" fill="#38bdf8" stroke="${INK}" stroke-width="1.3" stroke-linejoin="round"/>
    <circle cx="15.2" cy="11.2" r="2.7" fill="#facc15" stroke="${INK}" stroke-width="1.4"/>
    <circle cx="15.2" cy="11.2" r="1" fill="#ef4444"/>
  `,

  bolt: `
    <polygon points="13.5,2.2 5,13.2 11.4,13.2 9.8,21.8 19,10.5 12.8,10.5" fill="#facc15" stroke="${INK}" stroke-width="1.7" stroke-linejoin="round"/>
    <polygon points="13.1,4.6 7.8,11.6 12,11.6" fill="#fef9c3"/>
  `,

  meteor: `
    <path d="M19.8 4.2l-5.6 2.1 1.6 1.6-6.2 4.1 2.4 2.4 4.1-6.2 1.6 1.6 2.1-5.6z" fill="#f97316" stroke="${INK}" stroke-width="1.4" stroke-linejoin="round"/>
    <circle cx="9.2" cy="14.8" r="5.4" fill="#ef4444" stroke="${INK}" stroke-width="1.7"/>
    <circle cx="8.6" cy="15.2" r="3" fill="#facc15"/>
    <circle cx="7.9" cy="15.8" r="1.2" fill="#fef9c3"/>
  `,

  trophy: `
    <path d="M6.5 4.2h11v4.6a5.5 5.5 0 0 1-11 0V4.2z" fill="#facc15" stroke="${INK}" stroke-width="1.7" stroke-linejoin="round"/>
    <path d="M6.5 5.8H3.6a1.5 1.5 0 0 0-1.4 1.7c.3 2.3 1.7 4 4.3 4.3M17.5 5.8h2.9a1.5 1.5 0 0 1 1.4 1.7c-.3 2.3-1.7 4-4.3 4.3" fill="none" stroke="#f59e0b" stroke-width="2" stroke-linecap="round"/>
    <path d="M10.4 14.2h3.2v3.2h-3.2z" fill="#f59e0b" stroke="${INK}" stroke-width="1.4"/>
    <path d="M7.2 17.4h9.6l1 2.8H6.2l1-2.8z" fill="#fbbf24" stroke="${INK}" stroke-width="1.6" stroke-linejoin="round"/>
    <path d="M8.5 5.8h2.5v4.5L8.5 8.5V5.8z" fill="#fef9c3"/>
  `,

  save: `
    <path d="M4.2 3.5h12.6l3 3v14a1.5 1.5 0 0 1-1.5 1.5H5.7a1.5 1.5 0 0 1-1.5-1.5V3.5z" fill="#3b82f6" stroke="${INK}" stroke-width="1.7" stroke-linejoin="round"/>
    <rect x="7.5" y="3.8" width="8.4" height="5.4" rx="1" fill="#e2e8f0" stroke="${INK}" stroke-width="1.3"/>
    <rect x="12.6" y="4.8" width="1.8" height="3.2" fill="#1e293b"/>
    <rect x="6.8" y="12.5" width="10.4" height="6.8" rx="1.2" fill="#0f172a" stroke="#7dd3fc" stroke-width="1.2"/>
    <path d="M8.8 15h6.4M8.8 17.3h4.2" stroke="#38bdf8" stroke-width="1.5" stroke-linecap="round"/>
  `,

  // Gameplay & Actions
  keyboard: `
    <rect x="2.2" y="5.5" width="19.6" height="13" rx="2.8" fill="#1e293b" stroke="${INK}" stroke-width="1.7"/>
    <rect x="3.5" y="6.8" width="17" height="10.4" rx="1.8" fill="#334155"/>
    <rect x="5" y="8.4" width="2.4" height="2.2" rx="0.5" fill="#7dd3fc"/>
    <rect x="8.4" y="8.4" width="2.4" height="2.2" rx="0.5" fill="#e2e8f0"/>
    <rect x="11.8" y="8.4" width="2.4" height="2.2" rx="0.5" fill="#e2e8f0"/>
    <rect x="15.2" y="8.4" width="3.8" height="2.2" rx="0.5" fill="#facc15"/>
    <rect x="5" y="11.6" width="3" height="2.2" rx="0.5" fill="#e2e8f0"/>
    <rect x="9" y="11.6" width="2.6" height="2.2" rx="0.5" fill="#facc15"/>
    <rect x="12.6" y="11.6" width="2.6" height="2.2" rx="0.5" fill="#e2e8f0"/>
    <rect x="16.2" y="11.6" width="2.8" height="2.2" rx="0.5" fill="#7dd3fc"/>
    <rect x="7.4" y="14.6" width="9.2" height="1.8" rx="0.6" fill="#38bdf8"/>
  `,

  target: `
    <circle cx="12" cy="12" r="8.6" fill="#0f172a" stroke="#38bdf8" stroke-width="1.8"/>
    <circle cx="12" cy="12" r="5" fill="none" stroke="#facc15" stroke-width="1.7"/>
    <circle cx="12" cy="12" r="2.2" fill="#ef4444" stroke="${INK}" stroke-width="1"/>
    <path d="M12 1.8v3.6M12 18.6v3.6M1.8 12h3.6M18.6 12h3.6" stroke="#bae6fd" stroke-width="1.9" stroke-linecap="round"/>
  `,

  sword: `
    <path d="M4.2 19.8l4.5-1.5 9.8-9.8 1.5-4.5-4.5 1.5-9.8 9.8-1.5 4.5z" fill="#38bdf8" stroke="${INK}" stroke-width="1.6" stroke-linejoin="round"/>
    <path d="M8.7 15.3l9.2-9.2-1.4-1.4-9.2 9.2z" fill="#e0f2fe"/>
    <path d="M4.8 14.2l5 5" stroke="#facc15" stroke-width="2.4" stroke-linecap="round"/>
    <path d="M3.2 20.8l3.2-3.2" stroke="#f59e0b" stroke-width="2.3" stroke-linecap="round"/>
  `,

  swords: `
    <path d="M18.8 3.5l1.7 1.7-11.2 11.2-2.2.5.5-2.2L18.8 3.5z" fill="#38bdf8" stroke="${INK}" stroke-width="1.5" stroke-linejoin="round"/>
    <path d="M5.2 3.5L3.5 5.2l11.2 11.2 2.2.5-.5-2.2L5.2 3.5z" fill="#e2e8f0" stroke="${INK}" stroke-width="1.5" stroke-linejoin="round"/>
    <path d="M4.8 14.5l4.7 4.7M19.2 14.5l-4.7 4.7" stroke="#facc15" stroke-width="2.2" stroke-linecap="round"/>
    <path d="M3.8 20.2l2.6-2.6M20.2 20.2l-2.6-2.6" stroke="#f97316" stroke-width="2.2" stroke-linecap="round"/>
  `,

  lock: `
    <path d="M7.6 10.6V7.8a4.4 4.4 0 0 1 8.8 0v2.8" fill="none" stroke="#94a3b8" stroke-width="2.4" stroke-linecap="round"/>
    <rect x="4.8" y="10.2" width="14.4" height="10.8" rx="2.6" fill="#475569" stroke="${INK}" stroke-width="1.7"/>
    <rect x="6.4" y="11.6" width="11.2" height="3.2" rx="1" fill="#64748b"/>
    <circle cx="12" cy="15.2" r="1.7" fill="#facc15" stroke="${INK}" stroke-width="1"/>
    <path d="M12 16.8v2" stroke="#facc15" stroke-width="1.7" stroke-linecap="round"/>
  `,

  unlock: `
    <path d="M8 10.5V7.5a4.4 4.4 0 0 1 8.2-2.1" fill="none" stroke="#facc15" stroke-width="2.4" stroke-linecap="round"/>
    <rect x="4.8" y="10.2" width="14.4" height="10.8" rx="2.6" fill="#22c55e" stroke="${INK}" stroke-width="1.7"/>
    <rect x="6.4" y="11.6" width="11.2" height="3" rx="1" fill="#86efac" opacity="0.65"/>
    <circle cx="12" cy="15.2" r="1.7" fill="#fef08a" stroke="${INK}" stroke-width="1"/>
    <path d="M12 16.8v2" stroke="#fef08a" stroke-width="1.7" stroke-linecap="round"/>
  `,

  gift: `
    <rect x="3.5" y="9.5" width="17" height="11" rx="2" fill="#3b82f6" stroke="${INK}" stroke-width="1.7"/>
    <rect x="2.5" y="6.8" width="19" height="4.2" rx="1.4" fill="#60a5fa" stroke="${INK}" stroke-width="1.6"/>
    <rect x="10.3" y="6.8" width="3.4" height="13.7" fill="#facc15" stroke="${INK}" stroke-width="1.3"/>
    <path d="M12 6.8C10 3.2 6.4 3.4 6.6 5.6c.2 1.6 3.1 1.4 5.4 1.2zm0 0c2-3.6 5.6-3.4 5.4-1.2-.2 1.6-3.1 1.4-5.4 1.2z" fill="#fde047" stroke="${INK}" stroke-width="1.4" stroke-linejoin="round"/>
  `,

  rocket: `
    <path d="M19.8 4.2c-4.5.2-8.4 2.4-11.2 6.2L5 11.4l-1.8 3.2 3.5.8 2 2 .8 3.5 3.2-1.8 1-3.6c3.8-2.8 6-6.7 6.1-11.3z" fill="#e2e8f0" stroke="${INK}" stroke-width="1.6" stroke-linejoin="round"/>
    <path d="M19.8 4.2c-2.6.2-5 1.1-7 2.6l4.4 4.4c1.5-2 2.4-4.4 2.6-7z" fill="#ef4444" stroke="${INK}" stroke-width="1.4" stroke-linejoin="round"/>
    <circle cx="13.2" cy="10.8" r="2.2" fill="#38bdf8" stroke="${INK}" stroke-width="1.3"/>
    <path d="M5.5 18.5c-1.8.4-2.5 1.8-2.6 2.6.8-.1 2.2-.8 2.6-2.6z" fill="#facc15" stroke="#f97316" stroke-width="1.5" stroke-linejoin="round"/>
  `,

  flame: `
    <path d="M12.4 2.4c1.2 3.5 4.9 5.5 5.8 9.2.8 3.2-.7 7.6-6.2 9.4-4.7-1.1-7-4.7-6.2-8.5.5-2.3 1.9-4.1 3.2-5.4-.1 1.8.8 2.9 1.7 3.2-.6-2.8.2-5.6 1.7-7.9z" fill="#f97316" stroke="${INK}" stroke-width="1.7" stroke-linejoin="round"/>
    <path d="M12.3 9.4c1.3 1.9 2.7 3.6 2.5 6-.2 2-1.5 3.4-2.8 4-1.8-.8-2.9-2.4-2.7-4.3.2-1.9 1.6-3.7 3-5.7z" fill="#fde047"/>
  `,

  shield: `
    <path d="M12 2.6l7.8 3v5.7c0 4.8-3.3 8.5-7.8 10.1-4.5-1.6-7.8-5.3-7.8-10.1V5.6l7.8-3z" fill="#0ea5e9" stroke="${INK}" stroke-width="1.7" stroke-linejoin="round"/>
    <path d="M12 4.6l5.8 2.2v4.5c0 3.5-2.3 6.4-5.8 7.8V4.6z" fill="#0284c7"/>
    <polygon points="12,7.2 15.2,11.2 12,15.5 8.8,11.2" fill="#fef08a" stroke="${INK}" stroke-width="1.3" stroke-linejoin="round"/>
  `,

  battery: `
    <rect x="8.8" y="2.2" width="6.4" height="2.4" rx="0.8" fill="#cbd5e1" stroke="${INK}" stroke-width="1.4"/>
    <rect x="5.4" y="4.6" width="13.2" height="17" rx="2.5" fill="#1e293b" stroke="${INK}" stroke-width="1.7"/>
    <rect x="7.4" y="14.8" width="9.2" height="4.4" rx="1" fill="#22c55e"/>
    <rect x="7.4" y="9.8" width="9.2" height="3.8" rx="1" fill="#4ade80"/>
    <rect x="7.4" y="6.4" width="9.2" height="2.4" rx="0.8" fill="#bbf7d0"/>
  `,

  ice: `
    <path d="M12 2.2v19.6M3.5 7.1l17 9.8M20.5 7.1l-17 9.8" stroke="${INK}" stroke-width="3.6" stroke-linecap="round"/>
    <path d="M12 2.2v19.6M3.5 7.1l17 9.8M20.5 7.1l-17 9.8" stroke="#22d3ee" stroke-width="2" stroke-linecap="round"/>
    <polygon points="12,7.8 15.6,9.9 15.6,14.1 12,16.2 8.4,14.1 8.4,9.9" fill="#cffafe" stroke="${INK}" stroke-width="1.4" stroke-linejoin="round"/>
  `,

  fortress: `
    <path d="M3.5 19.8V8.5h3.2V5.5h3.2v3h4.2v-3h3.2v3h3.2v11.3H3.5z" fill="#64748b" stroke="${INK}" stroke-width="1.7" stroke-linejoin="round"/>
    <path d="M3.5 11.2h17" stroke="${INK}" stroke-width="1.4"/>
    <rect x="9.5" y="13.5" width="5" height="6.3" rx="1.6" fill="#38bdf8" stroke="${INK}" stroke-width="1.4"/>
    <rect x="5.5" y="13.5" width="2.2" height="2.8" rx="0.5" fill="#facc15"/>
    <rect x="16.3" y="13.5" width="2.2" height="2.8" rx="0.5" fill="#facc15"/>
  `,

  heart: `
    <path d="M12 20.5S3.4 15.2 3.4 9.1A4.7 4.7 0 0 1 12 6.4a4.7 4.7 0 0 1 8.6 2.7c0 6.1-8.6 11.4-8.6 11.4z" fill="#ef4444" stroke="${INK}" stroke-width="1.7" stroke-linejoin="round"/>
    <path d="M6.4 8.2a2.4 2.4 0 0 1 3.2-1.4" fill="none" stroke="#fecaca" stroke-width="1.8" stroke-linecap="round"/>
  `,

  upgrade: `
    <polygon points="12,3 20,11.2 15.4,11.2 15.4,20.5 8.6,20.5 8.6,11.2 4,11.2" fill="#4ade80" stroke="${INK}" stroke-width="1.7" stroke-linejoin="round"/>
    <polygon points="12,5.6 16.5,10.2 12,10.2" fill="#dcfce7"/>
  `,

  levelup: `
    <polygon points="12,2.8 19.6,10.2 15.8,10.2 19.6,14.8 15.2,14.8 15.2,21 8.8,21 8.8,14.8 4.4,14.8 8.2,10.2 4.4,10.2" fill="#4ade80" stroke="${INK}" stroke-width="1.6" stroke-linejoin="round"/>
    <path d="M12 5.2l3.8 3.6h-3.8z" fill="#fef08a"/>
  `,

  check: `
    <circle cx="12" cy="12" r="9" fill="#22c55e" stroke="${INK}" stroke-width="1.7"/>
    <path d="M7.6 12.2l3 3.1 6-6.3" fill="none" stroke="#ffffff" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>
  `,

  wing: `
    <path d="M3 14.5C6.5 8 13.5 5 21 4.8c-1.8 3.8-4.5 6.4-7.4 7.7l4.2.5c-2.6 2.8-6.4 4.6-10.5 5.2l2-3.4-6.3-.3z" fill="#38bdf8" stroke="${INK}" stroke-width="1.5" stroke-linejoin="round"/>
    <path d="M7.2 12.4c3-3 7.1-4.8 11.4-5.4-1.5 2.1-3.8 3.8-6.8 4.8l-4.6.6z" fill="#e0f2fe"/>
  `,

  sparkle: `
    <path d="M12 2.4l2.2 6.4 6.4 2.2-6.4 2.2L12 19.6l-2.2-6.4-6.4-2.2 6.4-2.2L12 2.4z" fill="#fde047" stroke="${INK}" stroke-width="1.5" stroke-linejoin="round"/>
    <path d="M18.6 15.2l.9 2.4 2.4.9-2.4.9-.9 2.4-.9-2.4-2.4-.9 2.4-.9.9-2.4z" fill="#38bdf8" stroke="${INK}" stroke-width="1.1" stroke-linejoin="round"/>
  `,

  stats: `
    <rect x="3.5" y="13" width="4.4" height="7.6" rx="1.2" fill="#38bdf8" stroke="${INK}" stroke-width="1.5"/>
    <rect x="9.8" y="8.2" width="4.4" height="12.4" rx="1.2" fill="#facc15" stroke="${INK}" stroke-width="1.5"/>
    <rect x="16.1" y="3.8" width="4.4" height="16.8" rx="1.2" fill="#4ade80" stroke="${INK}" stroke-width="1.5"/>
  `,

  galaxy: `
    <ellipse cx="12" cy="12" rx="9.5" ry="4.1" transform="rotate(-26 12 12)" fill="none" stroke="#c084fc" stroke-width="2.1"/>
    <circle cx="12" cy="12" r="5" fill="#6366f1" stroke="${INK}" stroke-width="1.6"/>
    <circle cx="10.8" cy="10.6" r="1.8" fill="#bae6fd"/>
    <circle cx="18.6" cy="7.6" r="1.5" fill="#fde047" stroke="${INK}" stroke-width="0.9"/>
  `,

  export_up: `
    <path d="M4 14.5v4.2A1.8 1.8 0 0 0 5.8 20.5h12.4a1.8 1.8 0 0 0 1.8-1.8v-4.2" fill="none" stroke="#38bdf8" stroke-width="2.4" stroke-linecap="round"/>
    <polygon points="12,3.2 17.8,9.6 14.2,9.6 14.2,16 9.8,16 9.8,9.6 6.2,9.6" fill="#facc15" stroke="${INK}" stroke-width="1.5" stroke-linejoin="round"/>
  `,

  import_down: `
    <path d="M4 14.5v4.2A1.8 1.8 0 0 0 5.8 20.5h12.4a1.8 1.8 0 0 0 1.8-1.8v-4.2" fill="none" stroke="#4ade80" stroke-width="2.4" stroke-linecap="round"/>
    <polygon points="12,16.5 17.8,10.1 14.2,10.1 14.2,3.7 9.8,3.7 9.8,10.1 6.2,10.1" fill="#38bdf8" stroke="${INK}" stroke-width="1.5" stroke-linejoin="round"/>
  `,

  copy: `
    <rect x="8.2" y="3.5" width="11.6" height="14" rx="2" fill="#38bdf8" stroke="${INK}" stroke-width="1.6"/>
    <rect x="4.2" y="6.8" width="11.6" height="14" rx="2" fill="#e2e8f0" stroke="${INK}" stroke-width="1.6"/>
    <path d="M7.2 11.2h5.6M7.2 14.5h4.2" stroke="#1e293b" stroke-width="1.6" stroke-linecap="round"/>
  `,

  warn: `
    <polygon points="12,3 21.5,19.8 2.5,19.8" fill="#facc15" stroke="${INK}" stroke-width="1.7" stroke-linejoin="round"/>
    <path d="M12 9.2v4.8" stroke="${INK}" stroke-width="2.4" stroke-linecap="round"/>
    <circle cx="12" cy="16.8" r="1.35" fill="${INK}"/>
  `,

  trash: `
    <path d="M4.5 6.8h15M8.8 6.8V4.5h6.4v2.3" stroke="#fca5a5" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M6.2 7.2h11.6l-1.1 13.2a1.5 1.5 0 0 1-1.5 1.4H8.8a1.5 1.5 0 0 1-1.5-1.4L6.2 7.2z" fill="#ef4444" stroke="${INK}" stroke-width="1.6" stroke-linejoin="round"/>
    <path d="M10 11v6.5M14 11v6.5" stroke="#fecaca" stroke-width="1.7" stroke-linecap="round"/>
  `,

  back: `
    <polygon points="3.5,12 11.2,4.8 11.2,8.8 20.5,8.8 20.5,15.2 11.2,15.2 11.2,19.2" fill="#38bdf8" stroke="${INK}" stroke-width="1.7" stroke-linejoin="round"/>
    <path d="M6.5 12l3.8-3.4v2.2h8.2" fill="none" stroke="#bae6fd" stroke-width="1.2"/>
  `,

  manual: `
    <path d="M9 12.2V5.8a1.4 1.4 0 0 1 2.8 0v4.4m0-5.4a1.4 1.4 0 0 1 2.8 0v5.4m0-4.2a1.4 1.4 0 0 1 2.8 0v4.8m0-2.6a1.3 1.3 0 0 1 2.6 0v5.2a6.4 6.4 0 0 1-6.4 6.4h-1.8a6 6 0 0 1-5.6-3.9L4.3 12a1.4 1.4 0 0 1 2.4-1.4L9 13.4" fill="#fde047" stroke="${INK}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>
  `,

  boom: `
    <polygon points="12,2.2 14.5,7.4 20.2,5.6 17.5,10.8 21.8,14.5 16.1,15.5 16.5,21.2 11.8,17.4 6.8,20.8 7.8,15.1 2.4,13.4 7.2,10.2 4.8,4.8 10.2,7.2" fill="#f97316" stroke="${INK}" stroke-width="1.6" stroke-linejoin="round"/>
    <polygon points="12,6.8 13.8,10.2 17.4,11.2 14.2,13.4 14.8,16.8 11.8,14.8 8.6,16.4 9.5,13 6.8,10.8 10.4,10" fill="#fef08a"/>
  `,

  celebrate: `
    <polygon points="12,2.6 14.8,8.1 21,9 16.5,13.4 17.6,19.6 12,16.7 6.4,19.6 7.5,13.4 3,9 9.2,8.1" fill="#fde047" stroke="${INK}" stroke-width="1.6" stroke-linejoin="round"/>
    <circle cx="4.5" cy="4.8" r="1.4" fill="#38bdf8"/>
    <circle cx="19.8" cy="4.6" r="1.4" fill="#f472b6"/>
    <circle cx="20.4" cy="18.2" r="1.3" fill="#4ade80"/>
  `,

  retry: `
    <path d="M5.5 12a6.5 6.5 0 1 1 1.7 4.4" fill="none" stroke="${INK}" stroke-width="4.2" stroke-linecap="round"/>
    <path d="M5.5 12a6.5 6.5 0 1 1 1.7 4.4" fill="none" stroke="#38bdf8" stroke-width="2.3" stroke-linecap="round"/>
    <polygon points="2.5,11.8 8.8,11.8 5.4,16.5" fill="#fde047" stroke="${INK}" stroke-width="1.3" stroke-linejoin="round"/>
  `,

  eye: `
    <path d="M2.2 12S6 6.2 12 6.2 21.8 12 21.8 12 18 17.8 12 17.8 2.2 12 2.2 12z" fill="#e0f2fe" stroke="${INK}" stroke-width="1.7" stroke-linejoin="round"/>
    <circle cx="12" cy="12" r="3.4" fill="#0ea5e9" stroke="${INK}" stroke-width="1.4"/>
    <circle cx="12" cy="12" r="1.4" fill="#0f172a"/>
    <circle cx="10.9" cy="10.9" r="0.8" fill="#ffffff"/>
  `,

  // Achievements & Title Badges
  rookie: `
    <polygon points="12,3.4 19.6,8.2 19.6,17.2 12,21 4.4,17.2 4.4,8.2" fill="#22c55e" stroke="${INK}" stroke-width="1.7" stroke-linejoin="round"/>
    <polygon points="12,3.4 19.6,8.2 19.6,17.2 12,21" fill="#facc15" stroke="${INK}" stroke-width="1.5" stroke-linejoin="round"/>
    <polygon points="12,7.4 15.2,10.2 12,13.6 8.8,10.2" fill="#ffffff" opacity="0.8"/>
  `,

  tools: `
    <path d="M14.8 4.4a4.4 4.4 0 0 0-5.4 5.4L4.2 15a2.1 2.1 0 1 0 3 3l5.2-5.2a4.4 4.4 0 0 0 5.4-5.4l-2.3 2.3-2.2-2.2 2.3-2.3z" fill="#cbd5e1" stroke="${INK}" stroke-width="1.6" stroke-linejoin="round"/>
    <path d="M5.6 5.6l3.2 1.2 1.1 2.4-2.1 2.1-2.4-1.1L4.2 7l1.4-1.4z" fill="#f59e0b" stroke="${INK}" stroke-width="1.4" stroke-linejoin="round"/>
    <path d="M13.6 13.6l6 6" stroke="#38bdf8" stroke-width="2.5" stroke-linecap="round"/>
  `,

  dragon: `
    <path d="M4.2 14.5L6.5 6.8l3.8 2.2L13 4.2l2.6 4.2 4.2-1.2-1.8 5.2 2.4 2.8-5.4 4.8H8.2l-4-5.5z" fill="#ef4444" stroke="${INK}" stroke-width="1.7" stroke-linejoin="round"/>
    <path d="M8.5 11.2l3.8 1.5-2.8 1.8-1-3.3z" fill="#fde047" stroke="${INK}" stroke-width="1"/>
    <path d="M14.5 11.2l3.2.8-2 2.2-1.2-3z" fill="#fde047" stroke="${INK}" stroke-width="1"/>
    <path d="M9.6 17.5h4.8l-1.2 2.2h-2.4l-1.2-2.2z" fill="#fb923c"/>
  `,

  gem: `
    <polygon points="7,4.2 17,4.2 21.4,10 12,20.8 2.6,10" fill="#38bdf8" stroke="${INK}" stroke-width="1.7" stroke-linejoin="round"/>
    <polygon points="7,4.2 17,4.2 15.2,10 8.8,10" fill="#bae6fd"/>
    <polygon points="12,20.8 15.2,10 21.4,10" fill="#0284c7"/>
    <polygon points="8.8,10 15.2,10 12,20.8" fill="#7dd3fc"/>
  `,

  medal: `
    <path d="M7.5 2.5h3.5l1 5.8H8.5L7.5 2.5zm5.5 0h3.5l-1 5.8H12l1-5.8z" fill="#ef4444" stroke="${INK}" stroke-width="1.4" stroke-linejoin="round"/>
    <circle cx="12" cy="14.6" r="6.4" fill="#facc15" stroke="${INK}" stroke-width="1.7"/>
    <polygon points="12,10.8 13.1,13.2 15.7,13.6 13.8,15.4 14.3,18 12,16.7 9.7,18 10.2,15.4 8.3,13.6 10.9,13.2" fill="#fffbeb" stroke="#b45309" stroke-width="0.9"/>
  `,

  wheel: `
    <circle cx="12" cy="12" r="8.6" fill="#334155" stroke="${INK}" stroke-width="1.8"/>
    <circle cx="12" cy="12" r="4.5" fill="#94a3b8" stroke="${INK}" stroke-width="1.4"/>
    <circle cx="12" cy="12" r="1.7" fill="#facc15"/>
    <path d="M12 4.2v3.3M12 16.5v3.3M4.2 12h3.3M16.5 12h3.3" stroke="#e2e8f0" stroke-width="1.8" stroke-linecap="round"/>
  `,

  wave: `
    <path d="M2.5 15.2c1.8-4.8 5.2-8.2 9.4-8.2 2.4 0 4.4 1.2 4.4 3.2 0 1.4-1.1 2.4-2.4 2.4-1.1 0-1.9-.7-1.9-1.7 0-.5.2-1 .6-1.3-.9-.4-2.1-.2-3 .8-1.1 1.2-1.2 3.1.2 4.4 1.6 1.5 4.4 1.6 6.8.2 1.8-1 3.3-2.5 4.9-3.2v6.4H2.5v-3z" fill="#0ea5e9" stroke="${INK}" stroke-width="1.6" stroke-linejoin="round"/>
    <path d="M4.2 13.8c1.4-3.1 4-5.4 7.2-5.6 1.4-.1 2.6.4 3.1 1.1-1.6-.4-3.5.1-4.8 1.5-1.1 1.2-1.4 2.8-.6 4.1-1.9-.1-3.6-.4-4.9-1.1z" fill="#bae6fd"/>
  `,

  wrench: `
    <path d="M19.8 7.6a4.7 4.7 0 0 1-6.2 4.5l-6.1 6.1a2.2 2.2 0 1 1-3.1-3.1l6.1-6.1A4.7 4.7 0 0 1 16.7 3l-2.6 2.6 2.3 2.3L19 5.3c.5.7.8 1.5.8 2.3z" fill="#cbd5e1" stroke="${INK}" stroke-width="1.6" stroke-linejoin="round"/>
    <circle cx="6.2" cy="17.8" r="1.1" fill="#facc15"/>
    <path d="M7.5 15.2l5.2-5.2" stroke="#f8fafc" stroke-width="1.3" stroke-linecap="round"/>
  `,

  globe: `
    <circle cx="12" cy="12" r="8.8" fill="#0ea5e9" stroke="${INK}" stroke-width="1.7"/>
    <ellipse cx="12" cy="12" rx="4.2" ry="8.6" fill="none" stroke="#bae6fd" stroke-width="1.5"/>
    <path d="M3.6 9.2h16.8M3.6 14.8h16.8" stroke="#bae6fd" stroke-width="1.4"/>
  `,

  down_arrow: `
    <polygon points="12,21 20,12.8 15.4,12.8 15.4,3.5 8.6,3.5 8.6,12.8 4,12.8" fill="#38bdf8" stroke="${INK}" stroke-width="1.7" stroke-linejoin="round"/>
    <polygon points="12,18.4 16.5,13.8 12,13.8" fill="#e0f2fe"/>
  `,

  blind_fade: `
    <circle cx="12" cy="12" r="8.6" fill="#334155" stroke="${INK}" stroke-width="1.7"/>
    <path d="M12 3.4a8.6 8.6 0 0 1 0 17.2z" fill="#38bdf8" stroke="${INK}" stroke-width="1.4"/>
    <circle cx="12" cy="12" r="3.1" fill="#fde047" stroke="${INK}" stroke-width="1.3"/>
  `,

  blind: `
    <path d="M2.6 9.2h18.8l-.8 4.8a3.2 3.2 0 0 1-3.1 2.6h-2.7l-1.9-2.8h-1.8l-1.9 2.8H6.5a3.2 3.2 0 0 1-3.1-2.6l-.8-4.8z" fill="#1e293b" stroke="${INK}" stroke-width="1.7" stroke-linejoin="round"/>
    <path d="M4.2 10.6h6.2l-1.2 4H5.2l-1-4zm9.4 0h6.2l-1 4h-4l-1.2-4z" fill="#38bdf8"/>
    <path d="M5 11.4h3.2l-.7 1.5H4.7zm9.6 0h3.2l-.7 1.5h-2.8z" fill="#e0f2fe"/>
  `,

  timer: `
    <path d="M9.2 2.4h5.6M12 2.4v2.6" stroke="#facc15" stroke-width="2" stroke-linecap="round"/>
    <circle cx="12" cy="13.2" r="7.8" fill="#1e293b" stroke="${INK}" stroke-width="1.7"/>
    <circle cx="12" cy="13.2" r="6" fill="#0ea5e9" stroke="#38bdf8" stroke-width="1"/>
    <path d="M12 13.2V8.8M12 13.2l3.4 1.8" stroke="#fef08a" stroke-width="2" stroke-linecap="round"/>
    <circle cx="12" cy="13.2" r="1.3" fill="#ffffff"/>
  `,

  infinity: `
    <path d="M7.6 15.8c-2.2 0-3.8-1.6-3.8-3.8s1.6-3.8 3.8-3.8c2.4 0 3.7 2.2 4.4 3.8.7 1.6 2 3.8 4.4 3.8 2.2 0 3.8-1.6 3.8-3.8s-1.6-3.8-3.8-3.8c-2.4 0-3.7 2.2-4.4 3.8-.7 1.6-2 3.8-4.4 3.8z" fill="none" stroke="${INK}" stroke-width="4.4" stroke-linejoin="round"/>
    <path d="M7.6 15.8c-2.2 0-3.8-1.6-3.8-3.8s1.6-3.8 3.8-3.8c2.4 0 3.7 2.2 4.4 3.8.7 1.6 2 3.8 4.4 3.8 2.2 0 3.8-1.6 3.8-3.8s-1.6-3.8-3.8-3.8c-2.4 0-3.7 2.2-4.4 3.8-.7 1.6-2 3.8-4.4 3.8z" fill="none" stroke="#c084fc" stroke-width="2.4" stroke-linejoin="round"/>
  `,

  medal_gold: `
    <path d="M8 2.5h3l1 5.2H9L8 2.5zm5 0h3l-1 5.2h-3l1-5.2z" fill="#ef4444" stroke="${INK}" stroke-width="1.3" stroke-linejoin="round"/>
    <circle cx="12" cy="14.5" r="6.3" fill="#facc15" stroke="${INK}" stroke-width="1.6"/>
    <polygon points="12,10.7 13.1,13.1 15.7,13.5 13.8,15.3 14.3,17.8 12,16.6 9.7,17.8 10.2,15.3 8.3,13.5 10.9,13.1" fill="#fffbeb" stroke="#b45309" stroke-width="0.9"/>
  `,

  medal_silver: `
    <path d="M8 2.5h3l1 5.2H9L8 2.5zm5 0h3l-1 5.2h-3l1-5.2z" fill="#3b82f6" stroke="${INK}" stroke-width="1.3" stroke-linejoin="round"/>
    <circle cx="12" cy="14.5" r="6.3" fill="#cbd5e1" stroke="${INK}" stroke-width="1.6"/>
    <polygon points="12,10.7 13.1,13.1 15.7,13.5 13.8,15.3 14.3,17.8 12,16.6 9.7,17.8 10.2,15.3 8.3,13.5 10.9,13.1" fill="#ffffff" stroke="#475569" stroke-width="0.9"/>
  `,

  medal_bronze: `
    <path d="M8 2.5h3l1 5.2H9L8 2.5zm5 0h3l-1 5.2h-3l1-5.2z" fill="#16a34a" stroke="${INK}" stroke-width="1.3" stroke-linejoin="round"/>
    <circle cx="12" cy="14.5" r="6.3" fill="#d97706" stroke="${INK}" stroke-width="1.6"/>
    <polygon points="12,10.7 13.1,13.1 15.7,13.5 13.8,15.3 14.3,17.8 12,16.6 9.7,17.8 10.2,15.3 8.3,13.5 10.9,13.1" fill="#fed7aa" stroke="#78350f" stroke-width="0.9"/>
  `,

  shooting_star: `
    <path d="M3.2 18.8L11.2 11.2M6.2 20.5l6.2-6" stroke="#38bdf8" stroke-width="2.2" stroke-linecap="round"/>
    <polygon points="15.2,3.4 17.2,7.6 21.8,8.2 18.4,11.4 19.2,16 15.2,13.8 11.2,16 12,11.4 8.6,8.2 13.2,7.6" fill="#fde047" stroke="${INK}" stroke-width="1.5" stroke-linejoin="round"/>
  `,

  new_badge: `
    <rect x="2.8" y="6.2" width="18.4" height="11.6" rx="3" fill="#0ea5e9" stroke="${INK}" stroke-width="1.6"/>
    <polygon points="12,8.4 13.3,11 16.2,11.4 14.1,13.4 14.6,16.2 12,14.8 9.4,16.2 9.9,13.4 7.8,11.4 10.7,11" fill="#fef08a" stroke="${INK}" stroke-width="0.9"/>
  `,

  fast_forward: `
    <polygon points="3.2,5.6 12.2,12 3.2,18.4" fill="#fde047" stroke="${INK}" stroke-width="1.7" stroke-linejoin="round"/>
    <polygon points="11.6,5.6 20.8,12 11.6,18.4" fill="#f59e0b" stroke="${INK}" stroke-width="1.7" stroke-linejoin="round"/>
    <polygon points="12.6,7.4 18.6,12 12.6,12" fill="#fef08a"/>
  `,
  empty_box: `
    <polygon points="4.5,11 19.5,11 18,19.8 6,19.8" fill="#64748b" stroke="#0f172a" stroke-width="1.6" stroke-linejoin="round"/>
    <polygon points="5.5,11 18.5,11 17.5,14 6.5,14" fill="#334155"/>
    <polygon points="4.5,11 2.4,7.4 9.5,8.2 11.2,11" fill="#94a3b8" stroke="#0f172a" stroke-width="1.5" stroke-linejoin="round"/>
    <polygon points="19.5,11 21.6,7.4 14.5,8.2 12.8,11" fill="#94a3b8" stroke="#0f172a" stroke-width="1.5" stroke-linejoin="round"/>
    <path d="M9.6,5.8c0.8-1,2-1.4,3.1-0.9c0.9,0.4,1.3,1.3,0.9,2.1" fill="none" stroke="#cbd5e1" stroke-width="1.5" stroke-linecap="round"/>
    <circle cx="15.8" cy="5.4" r="0.9" fill="#cbd5e1"/>
  `,

  zoom: `
    <circle cx="10.5" cy="10.5" r="6.4" fill="#bae6fd" stroke="${INK}" stroke-width="1.8"/>
    <path d="M7.6 8.2a3.6 3.6 0 0 1 4.2-1.2" fill="none" stroke="#ffffff" stroke-width="1.5" stroke-linecap="round"/>
    <path d="M10.5 7.9v5.2M7.9 10.5h5.2" stroke="#0284c7" stroke-width="1.8" stroke-linecap="round"/>
    <path d="M15.4 15.4l4.8 4.8" stroke="${INK}" stroke-width="2.6" stroke-linecap="round"/>
    <path d="M15.4 15.4l4.8 4.8" stroke="#facc15" stroke-width="1.3" stroke-linecap="round"/>
  `,

  flag: `
    <path d="M6 3.4v17.4" stroke="${INK}" stroke-width="3.2" stroke-linecap="round"/>
    <path d="M6 3.4v17.4" stroke="#e2e8f0" stroke-width="1.6" stroke-linecap="round"/>
    <path d="M7.2 4.2l12.2 3.1-3.2 3.7 3.2 3.7-12.2-1.1V4.2z" fill="#38bdf8" stroke="${INK}" stroke-width="1.6" stroke-linejoin="round"/>
    <path d="M7.8 5.2l8.2 2.1-1.9 2.3-6.3-.7V5.2z" fill="#bae6fd"/>
    <circle cx="6" cy="3.2" r="1.6" fill="#facc15" stroke="${INK}" stroke-width="1.2"/>
  `,

  meadow: `
    <path d="M3 18.8c2.6-3.8 6-5.2 9-5.2s6.4 1.4 9 5.2H3z" fill="#16a34a" stroke="${INK}" stroke-width="1.6" stroke-linejoin="round"/>
    <path d="M12 13.6V7.6" stroke="${INK}" stroke-width="2.4" stroke-linecap="round"/>
    <path d="M12 10.6C8.2 10.6 5.6 8.2 5.4 4.8c3.6 0 6.2 2 6.6 5.8z" fill="#4ade80" stroke="${INK}" stroke-width="1.5" stroke-linejoin="round"/>
    <path d="M12 9.2C15.8 9.2 18.4 6.8 18.6 3.4c-3.6 0-6.2 2-6.6 5.8z" fill="#86efac" stroke="${INK}" stroke-width="1.5" stroke-linejoin="round"/>
    <path d="M5.4 17.6c2-2 4.3-2.9 6.6-2.9" stroke="#bbf7d0" stroke-width="1.2" stroke-linecap="round"/>
  `,

  anchor: `
    <circle cx="12" cy="5.2" r="2.6" fill="#facc15" stroke="${INK}" stroke-width="1.6"/>
    <path d="M12 7.8v11.6M8.2 10.2h7.6" stroke="${INK}" stroke-width="3.4" stroke-linecap="round"/>
    <path d="M12 7.8v11.6M8.2 10.2h7.6" stroke="#7dd3fc" stroke-width="1.6" stroke-linecap="round"/>
    <path d="M4.8 14.2a7.2 7.2 0 0 0 14.4 0" fill="none" stroke="${INK}" stroke-width="3.6" stroke-linecap="round"/>
    <path d="M4.8 14.2a7.2 7.2 0 0 0 14.4 0" fill="none" stroke="#38bdf8" stroke-width="1.8" stroke-linecap="round"/>
    <polygon points="4.2,12.2 6.8,14.6 3.4,15.6" fill="#facc15" stroke="${INK}" stroke-width="1.2" stroke-linejoin="round"/>
    <polygon points="19.8,12.2 17.2,14.6 20.6,15.6" fill="#facc15" stroke="${INK}" stroke-width="1.2" stroke-linejoin="round"/>
  `,

  torii: `
    <path d="M6.8 9.2v11.2M17.2 9.2v11.2" stroke="${INK}" stroke-width="4" stroke-linecap="round"/>
    <path d="M6.8 9.2v11.2M17.2 9.2v11.2" stroke="#ea580c" stroke-width="2" stroke-linecap="round"/>
    <path d="M4.6 10.4h14.8v2.4H4.6z" fill="#dc2626" stroke="${INK}" stroke-width="1.4" stroke-linejoin="round"/>
    <path d="M2.6 5.2c4.4 1.6 14.4 1.6 18.8 0l-.8 3.2c-4.2 1-13 1-17.2 0l-.8-3.2z" fill="#ef4444" stroke="${INK}" stroke-width="1.5" stroke-linejoin="round"/>
    <rect x="10.4" y="7.4" width="3.2" height="4.2" rx="0.6" fill="#facc15" stroke="${INK}" stroke-width="1.2"/>
    <path d="M4.4 6.2c4.2 1 11 1 15.2 0" stroke="#fde047" stroke-width="1.1" stroke-linecap="round"/>
  `,

  volcano: `
    <path d="M2.8 20.2L8.4 9.6h7.2l5.6 10.6H2.8z" fill="#4c1d95" stroke="${INK}" stroke-width="1.6" stroke-linejoin="round"/>
    <path d="M8.8 9.6h6.4l2.4 5.2-2.6-1.8-2.2 3.2-1.8-2.6-2.4 2-1.6-2.6 1.8-3.4z" fill="#f97316" stroke="${INK}" stroke-width="1.2" stroke-linejoin="round"/>
    <path d="M12 2.4c1.6 2.1 2.8 3.7 2.4 5.8-.3 1.4-1.3 2.1-2.4 2.1s-2.1-.7-2.4-2.1c-.4-2.1.8-3.7 2.4-5.8z" fill="#f43f5e" stroke="${INK}" stroke-width="1.4" stroke-linejoin="round"/>
    <path d="M12 5.2c.8 1.2 1.2 2.1 1 3-.2.7-.6 1.1-1 1.1s-.8-.4-1-1.1c-.2-.9.2-1.8 1-3z" fill="#fde047"/>
  `,

  cloud: `
    <path d="M6.8 18.8h10.8a4.2 4.2 0 0 0 .6-8.35A5.6 5.6 0 0 0 7.4 9.2a4.6 4.6 0 0 0-.6 9.6z" fill="#38bdf8" stroke="${INK}" stroke-width="1.7" stroke-linejoin="round"/>
    <path d="M7.6 12.6a4.4 4.4 0 0 1 8.1-2.1l-1.5 1.8H8.4l-.8.3z" fill="#bae6fd"/>
    <path d="M12 16.8v-4.2m-2.1 2 2.1-2.1 2.1 2.1" stroke="#fffbeb" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>
  `,

  logout: `
    <path d="M4.2 4.2h8.2v3.1h-2.1V6.3H6.3v11.4h4v-1h2.1v3.1H4.2z" fill="#94a3b8" stroke="${INK}" stroke-width="1.6" stroke-linejoin="round"/>
    <path d="M9.8 12h9.2m-3.4-3.6L19.8 12l-4.2 3.6" fill="none" stroke="#facc15" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M9.8 12h9.2m-3.4-3.6L19.8 12l-4.2 3.6" fill="none" stroke="${INK}" stroke-width="0.7" stroke-linecap="round" stroke-linejoin="round" opacity="0.35"/>
  `,

  ticket: `
    <path d="M3.2 7.2a1.4 1.4 0 0 1 1.4-1.4h14.8a1.4 1.4 0 0 1 1.4 1.4v2.6a2.2 2.2 0 0 0 0 4.4v2.6a1.4 1.4 0 0 1-1.4 1.4H4.6a1.4 1.4 0 0 1-1.4-1.4v-2.6a2.2 2.2 0 0 0 0-4.4V7.2z" fill="#facc15" stroke="${INK}" stroke-width="1.7" stroke-linejoin="round"/>
    <path d="M9.2 6.8v10.4" stroke="#b45309" stroke-width="1.5" stroke-dasharray="2.1 2"/>
    <circle cx="14.9" cy="12" r="2.2" fill="#fffbeb" stroke="#b45309" stroke-width="1.2"/>
  `,
};

export const EMOJI_TO_ICON_NAME = {
  '🤖': 'mecha',
  '🧑‍🚀': 'pilot',
  '💰': 'gold',
  '⭐': 'star',
  '☆': 'star_empty',
  '🌟': 'star_burst',
  '👑': 'crown',
  '🔄': 'switch',
  '🎵': 'bgm',
  '🔊': 'sound_on',
  '🔇': 'sound_off',
  '🗣️': 'tts_on',
  '🤫': 'tts_off',
  '🗺️': 'map',
  '⚡': 'bolt',
  '🏆': 'trophy',
  '💾': 'save',
  '⌨️': 'keyboard',
  '🎯': 'target',
  '⚔️': 'swords',
  '🔒': 'lock',
  '🔓': 'unlock',
  '🎁': 'gift',
  '🚀': 'rocket',
  '🔥': 'flame',
  '🛡️': 'shield',
  '🔋': 'battery',
  '❄️': 'ice',
  '🏰': 'fortress',
  '❤️': 'heart',
  '⬆️': 'upgrade',
  '⬇️': 'down_arrow',
  '🆙': 'levelup',
  '✅': 'check',
  '✈️': 'wing',
  '✨': 'sparkle',
  '📊': 'stats',
  '🌌': 'galaxy',
  '📤': 'export_up',
  '📥': 'import_down',
  '📋': 'copy',
  '⚠️': 'warn',
  '🗑️': 'trash',
  '⬅️': 'back',
  '🖐️': 'manual',
  '💥': 'boom',
  '🎉': 'celebrate',
  '💪': 'shield',
  '🔰': 'rookie',
  '🛠️': 'tools',
  '🐉': 'dragon',
  '💎': 'gem',
  '🎖️': 'medal',
  '🛞': 'wheel',
  '🌊': 'wave',
  '🔧': 'wrench',
  '👀': 'eye',
  '🌐': 'globe',
  '🫥': 'blind_fade',
  '🕶️': 'blind',
  '⏱️': 'timer',
  '♾️': 'infinity',
  '🥇': 'medal_gold',
  '🥈': 'medal_silver',
  '🥉': 'medal_bronze',
  '🌠': 'shooting_star',
  '🆕': 'new_badge',
  '⏩': 'fast_forward',
  '☄️': 'meteor',
  '🚩': 'flag',
  '🚨': 'warn',
  '📦': 'gift',
  '🌿': 'meadow',
  '⚓': 'anchor',
  '🏮': 'torii',
  '🌋': 'volcano',
  '☁️': 'cloud',
  '🚪': 'logout',
  '🎟️': 'ticket',
};

export const ICON_NAMES = Object.freeze(Object.keys(ICON_BODY));

/**
 * Render an inline cel-shaded mecha SVG icon.
 * @param {string} name - Icon key in ICON_BODY or an emoji mapped via EMOJI_TO_ICON_NAME
 * @param {{ size?: number, className?: string, label?: string }} [opts]
 * @returns {string}
 */
export function uiIcon(name, { size = 18, className = '', label = '' } = {}) {
  const key = ICON_BODY[name] ? name : (EMOJI_TO_ICON_NAME[name] || 'sparkle');
  const body = ICON_BODY[key];
  const cls = className ? `ui-icon ${className}` : 'ui-icon';
  const a11y = label
    ? `role="img" aria-label="${label}"`
    : 'aria-hidden="true"';
  return `<svg class="${cls}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" ${a11y}>${body}</svg>`;
}

/**
 * Render 3-star rating or difficulty star clusters using cel-shaded SVG stars.
 * @param {number} filled - Number of filled gold stars
 * @param {number} [total=0] - Total stars (if > filled, renders empty socket stars for remainder)
 * @param {number} [size=15]
 * @returns {string}
 */
export function uiStars(filled, total = filled, size = 15) {
  const count = Math.max(0, Math.min(5, Math.floor(filled || 0)));
  const max = Math.max(count, Math.min(5, Math.floor(total || 0)));
  let html = '';
  for (let i = 0; i < count; i++) {
    html += uiIcon('star', { size, className: 'ui-star-on' });
  }
  for (let i = count; i < max; i++) {
    html += uiIcon('star_empty', { size, className: 'ui-star-off' });
  }
  return `<span class="ui-stars-row" aria-hidden="true">${html}</span>`;
}

/**
 * Strip a leading mapped emoji from a data label (e.g. "🔥 烈焰猛攻" -> { iconKey: 'flame', text: '烈焰猛攻' }).
 * Keeps gameData.js strings 100% compatible with existing tests & saves while allowing crisp SVG rendering.
 * @param {string} raw
 * @returns {{ iconKey: string|null, text: string }}
 */
export function splitLeadingIcon(raw) {
  const str = String(raw ?? '').trim();
  for (const [emoji, key] of Object.entries(EMOJI_TO_ICON_NAME)) {
    if (str.startsWith(emoji)) {
      return { iconKey: key, text: str.slice(emoji.length).trim() };
    }
  }
  return { iconKey: null, text: str };
}
