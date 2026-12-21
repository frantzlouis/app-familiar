// Íconos de trazo (24×24). Decorativos: el texto de al lado dice qué son.
const P: Record<string, string> = {
  heart: 'M12 20s-7-4.4-7-9.6A4 4 0 0 1 12 8a4 4 0 0 1 7 2.4C19 15.6 12 20 12 20z',
  cal: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4',
  wallet: 'M3 7h18v12H3zM16 13h2M5 7l11-3 1 3',
  cross: 'M10 4h4v6h6v4h-6v6h-4v-6H4v-4h6z',
  pot: 'M4 10h16v3a6 6 0 0 1-6 6h-4a6 6 0 0 1-6-6zM8 7V5M12 7V4M16 7V5',
  check: 'M4 6l2 2 3-3M4 13l2 2 3-3M12 7h8M12 14h8M4 20h16',
  doc: 'M6 3h8l4 4v14H6zM14 3v4h4M9 12h6M9 16h6',
  house: 'M3 11l9-7 9 7M5 10v10h14V10M10 20v-6h4v6',
  cap: 'M2 9l10-5 10 5-10 5zM6 11v5c0 1 3 3 6 3s6-2 6-3v-5',
  book: 'M4 4h6a2 2 0 0 1 2 2v14a2 2 0 0 0-2-2H4zM20 4h-6a2 2 0 0 0-2 2v14a2 2 0 0 1 2-2h6z',
  home: 'M3 11l9-7 9 7M5 10v10h14V10',
  people: 'M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM3 20c0-3 3-5 6-5s6 2 6 5M17 11a2.5 2.5 0 1 0 0-5M21 20c0-2.5-1.5-4-4-4.5',
  menu: 'M4 7h16M4 12h16M4 17h16',
  cake: 'M4 21h16M5 21v-7h14v7M8 14v-3M12 14v-3M16 14v-3',
  bell: 'M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 20a2 2 0 0 0 4 0',
  shield: 'M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6z',
  plus: 'M12 5v14M5 12h14',
  back: 'M15 6l-6 6 6 6',
  chevron: 'M9 6l6 6-6 6',
  out: 'M10 4H5v16h5M15 8l4 4-4 4M19 12H9',
  syringe: 'M18 2l4 4M15 5l4 4M7 13l-4 4 4 4 4-4M9 11l6-6 4 4-6 6M11 9l4 4',
  pulse: 'M3 12h4l2-5 4 10 2-5h6'
};

export default function Icon({ name, size = 24, color = 'currentColor' }: { name: string; size?: number; color?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={P[name] ?? P.doc} />
    </svg>
  );
}
