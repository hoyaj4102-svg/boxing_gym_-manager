import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import type { Plan } from './lib/calc';
import type { Fav, FoodItem, Meal } from './lib/types';
import { addDays, todayYmd, uid } from './lib/date';
import { draftToItem, foodById, itemFromFood, sumNutri } from './lib/foodDb';

export interface AppState {
  plan: Plan | null;
  weights: Record<string, { am?: number; pm?: number }>;
  meals: Meal[];
  water: Record<string, number>;
  favorites: Fav[];
  checklist: Record<string, boolean>;
  /** Age the member typed on the age check. Under 18 is blocked (DEC-219). */
  age: number | null;
}
// Renamed from the prototype key so it cannot collide with other RM storage.
export const STORAGE_KEY = 'rm:fight-cut:v1';
const KEY = STORAGE_KEY;
export const MIN_AGE = 18;
export function isAdult(age: number | null | undefined): boolean { return typeof age === 'number' && Number.isFinite(age) && age >= MIN_AGE; }
const empty: AppState = { plan: null, weights: {}, meals: [], water: {}, favorites: [], checklist: {}, age: null };
function load(): AppState {
  try { const raw = localStorage.getItem(KEY); if (raw) return { ...empty, ...JSON.parse(raw) }; } catch { /* ignore */ }
  return empty;
}
export function totalsFor(s: AppState, date: string) { return sumNutri(s.meals.filter((m) => m.date === date).flatMap((m) => m.items)); }
export function latestWeight(s: AppState): { d: string; kg: number } | null {
  const ds = Object.keys(s.weights).sort().reverse();
  for (const d of ds) { const w = s.weights[d]; const kg = w.am ?? w.pm; if (kg != null) return { d, kg }; }
  return null;
}

const mk = (id: string, factor: number, label: string): FoodItem => draftToItem(itemFromFood(foodById(id), factor, label));
export function makeSample(): AppState {
  const t = todayYmd(); const start = addDays(t, -14);
  const plan: Plan = { sport: 'boxing', weighType: 'dayBefore', sex: 'M', age: 27, heightCm: 174, trainingPerWeek: 6, startKg: 68.0, currentKg: 65.3, targetKg: 63.5, weighInAt: addDays(t, 6) + 'T10:00', startDate: start, weightClass: '라이트웰터 63.5kg', waterLoading: false };
  const noise = [0, 0.2, -0.1, 0.1, 0.3, 0, -0.2, 0.1, 0.2, -0.1, 0, 0.1, -0.1, 0];
  const weights: AppState['weights'] = {};
  for (let i = 0; i < 14; i++) { const am = Math.round((68.0 - 2.7 * (i / 13) + noise[i]) * 10) / 10; weights[addDays(start, i)] = i % 3 === 0 ? { am, pm: Math.round((am + 0.7) * 10) / 10 } : { am }; }
  const y = addDays(t, -1);
  const lunchBox = [mk('chicken', 1, '1팩'), mk('brown', 0.5, '반 공기'), mk('salad', 1, '1팩')];
  const breakfast = [mk('greek', 1, '1컵'), mk('banana', 1, '1개')];
  const meals: Meal[] = [
    { id: uid(), date: y, time: '07:30', slot: '아침', title: '그릭요거트 + 바나나', items: breakfast.map((i) => ({ ...i, id: uid() })) },
    { id: uid(), date: y, time: '12:40', slot: '점심', title: '감량 도시락', items: lunchBox.map((i) => ({ ...i, id: uid() })) },
    { id: uid(), date: y, time: '19:10', slot: '저녁', title: '소고기 우둔살 + 흰쌀밥', items: [mk('beef', 1.5, '150g'), mk('rice', 0.5, '반 공기'), mk('kimchi', 1, '1접시')] },
    { id: uid(), date: t, time: '07:40', slot: '아침', title: '그릭요거트 + 바나나', items: breakfast.map((i) => ({ ...i, id: uid() })) },
  ];
  const favorites: Fav[] = [
    { id: uid(), title: '감량 도시락 (닭가슴살+현미밥 반+샐러드)', items: lunchBox },
    { id: uid(), title: '아침 요거트볼', items: breakfast },
    { id: uid(), title: '운동 후 프로틴 쉐이크', items: [mk('shake', 1, '1스쿱'), mk('banana', 0.5, '반 개')] },
  ];
  return { plan, weights, meals, water: { [y]: 2600, [t]: 1000 }, favorites, checklist: {}, age: 27 };
}

interface Ctx {
  state: AppState;
  setPlan: (p: Plan) => void;
  updatePlan: (patch: Partial<Plan>) => void;
  logWeight: (date: string, slot: 'am' | 'pm', kg: number) => void;
  addWater: (date: string, ml: number) => void;
  addMeal: (m: Omit<Meal, 'id'>) => void;
  removeMeal: (id: string) => void;
  addFav: (title: string, items: FoodItem[]) => void;
  removeFav: (id: string) => void;
  toggleCheck: (key: string) => void;
  loadSample: () => void;
  resetAll: () => void;
  setAge: (age: number) => void;
  deleteAllData: () => void;
}
const StoreCtx = createContext<Ctx | null>(null);

export function StoreProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AppState>(load);
  useEffect(() => {
    try {
      if (state === empty) localStorage.removeItem(KEY);
      else localStorage.setItem(KEY, JSON.stringify(state));
    } catch { /* quota */ }
  }, [state]);
  const ctx: Ctx = {
    state,
    setPlan: (p) => setState((s) => ({ ...s, plan: p })),
    updatePlan: (patch) => setState((s) => (s.plan ? { ...s, plan: { ...s.plan, ...patch } } : s)),
    logWeight: (date, slot, kg) => setState((s) => {
      const weights = { ...s.weights, [date]: { ...s.weights[date], [slot]: kg } };
      const next: AppState = { ...s, weights };
      const lw = latestWeight(next);
      if (s.plan && lw && lw.d === date) next.plan = { ...s.plan, currentKg: lw.kg };
      return next;
    }),
    addWater: (date, ml) => setState((s) => ({ ...s, water: { ...s.water, [date]: Math.max(0, (s.water[date] || 0) + ml) } })),
    addMeal: (m) => setState((s) => ({ ...s, meals: [...s.meals, { ...m, id: uid() }] })),
    removeMeal: (id) => setState((s) => ({ ...s, meals: s.meals.filter((m) => m.id !== id) })),
    addFav: (title, items) => setState((s) => ({ ...s, favorites: [{ id: uid(), title, items }, ...s.favorites] })),
    removeFav: (id) => setState((s) => ({ ...s, favorites: s.favorites.filter((f) => f.id !== id) })),
    toggleCheck: (key) => setState((s) => ({ ...s, checklist: { ...s.checklist, [key]: !s.checklist[key] } })),
    // The sample athlete keeps the age the member already confirmed.
    loadSample: () => setState((s) => ({ ...makeSample(), age: s.age })),
    resetAll: () => setState((s) => ({ ...empty, age: s.age })),
    setAge: (age) => setState((s) => (isAdult(age) ? { ...s, age } : { ...empty, age })),
    deleteAllData: () => { try { localStorage.removeItem(KEY); } catch { /* ignore */ } setState(empty); },
  };
  return <StoreCtx.Provider value={ctx}>{children}</StoreCtx.Provider>;
}
export function useStore(): Ctx { const c = useContext(StoreCtx); if (!c) throw new Error('StoreProvider missing'); return c; }
