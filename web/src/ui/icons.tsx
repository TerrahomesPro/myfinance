// Εικονίδια γραμμής (χωρίς εξωτερικές βιβλιοθήκες). Διακοσμητικά: aria-hidden.
const P = { width: 22, height: 22, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': 1.8,
  'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' } as const;
export const IconHome = () => <svg {...P}><path d="M4 11l8-7 8 7v9H4z" /></svg>;
export const IconPerson = () => <svg {...P}><circle cx="12" cy="8" r="4" /><path d="M4 21c1-4 4-6 8-6s7 2 8 6" /></svg>;
export const IconDeals = () => <svg {...P}><path d="M3 21h18M5 21V9l7-5 7 5v12M10 21v-6h4v6" /></svg>;
export const IconReports = () => <svg {...P}><path d="M5 20V10M12 20V4M19 20v-7" /></svg>;
export const IconAssistant = () => <svg {...P}><path d="M4 5h16v11H9l-5 4z" /></svg>;
