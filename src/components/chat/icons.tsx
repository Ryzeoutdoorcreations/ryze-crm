/** Line icons for the Messages screens. They take the text color, so they work in light and dark mode. */
type P = { className?: string };
const I = ({ className = "h-5 w-5", children }: P & { children: React.ReactNode }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden className={className}>{children}</svg>
);

export const HomeIcon = (p: P) => <I {...p}><path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z" /></I>;
export const DmIcon = (p: P) => <I {...p}><path d="M8 15H6l-3 3V6a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" /><path d="M10 11a2 2 0 0 1 2-2h7a2 2 0 0 1 2 2v9l-3-3h-6a2 2 0 0 1-2-2z" /></I>;
export const BellIcon = (p: P) => <I {...p}><path d="M6 8a6 6 0 1 1 12 0c0 7 3 8 3 8H3s3-1 3-8" /><path d="M10 20a2 2 0 0 0 4 0" /></I>;
export const SearchIcon = (p: P) => <I {...p}><circle cx="11" cy="11" r="7" /><path d="m20 20-4-4" /></I>;
export const HashIcon = (p: P) => <I {...p}><path d="M5 9h15M4 15h15M10 3 8 21M16 3l-2 18" /></I>;
export const LockIcon = (p: P) => <I {...p}><rect x="5" y="11" width="14" height="10" rx="2" fill="currentColor" stroke="none" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></I>;
export const AtIcon = (p: P) => <I {...p}><circle cx="12" cy="12" r="4" /><path d="M16 8v5a3 3 0 0 0 6 0v-1a10 10 0 1 0-4 8" /></I>;
export const StarIcon = ({ filled, ...p }: P & { filled?: boolean }) => <I {...p}><path fill={filled ? "currentColor" : "none"} d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2L12 17.3 6.4 20.2l1.1-6.2L3 9.6l6.2-.9z" /></I>;
export const ChevronIcon = (p: P) => <I {...p}><path d="m9 6 6 6-6 6" /></I>;
export const PlusIcon = (p: P) => <I {...p}><path d="M12 5v14M5 12h14" /></I>;
export const CatchUpIcon = (p: P) => <I {...p}><rect x="4" y="7" width="12" height="14" rx="2" /><path d="M8 7V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-2" /></I>;
export const CheckIcon = (p: P) => <I {...p}><path d="m5 12 5 5L20 7" /></I>;
