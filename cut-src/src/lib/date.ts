export const pad = (n: number) => String(n).padStart(2, '0');
export function ymd(d: Date): string { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
export function parseYmd(s: string): Date { const [y, m, d] = s.slice(0, 10).split('-').map(Number); return new Date(y, m - 1, d); }
export function addDays(s: string, n: number): string { const d = parseYmd(s); d.setDate(d.getDate() + n); return ymd(d); }
export function diffDays(from: string, to: string): number { return Math.round((parseYmd(to).getTime() - parseYmd(from).getTime()) / 86400000); }
export const todayYmd = () => ymd(new Date());
export function nowHM(): string { const d = new Date(); return pad(d.getHours()) + ':' + pad(d.getMinutes()); }
export function weekOf(s: string): string[] { const d = parseYmd(s); const dow = (d.getDay() + 6) % 7; const mon = addDays(s, -dow); return Array.from({ length: 7 }, (_, i) => addDays(mon, i)); }
export const DOW = ['월', '화', '수', '목', '금', '토', '일'];
export function md(s: string): string { const d = parseYmd(s); return (d.getMonth() + 1) + '/' + d.getDate(); }
export function dayNum(s: string): number { return parseYmd(s).getDate(); }
export function dowLabel(s: string): string { return DOW[(parseYmd(s).getDay() + 6) % 7]; }
export function uid(): string { return Math.random().toString(36).slice(2, 10); }
export const r1 = (n: number) => Math.round(n * 10) / 10;
