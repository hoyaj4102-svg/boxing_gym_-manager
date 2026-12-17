import { diffDays, todayYmd } from './date';

export type SportId = 'boxing' | 'bjj' | 'mma' | 'judo' | 'muaythai' | 'bodyprofile';
export type WeighType = 'dayBefore' | 'sameDay';
export type Sex = 'M' | 'F';
export interface WeightClass { label: string; kg: number }
export interface Sport { id: SportId; name: string; short: string; note: string; defaultWeigh: WeighType; classes: Record<Sex, WeightClass[]> }

const c = (label: string, kg: number): WeightClass => ({ label, kg });
const k = (...kgs: number[]) => kgs.map((x) => c(x + 'kg급', x));

export const SPORTS: Sport[] = [
  { id: 'boxing', name: '복싱', short: 'BOX', note: '아마추어(대한복싱협회) 체급 기준 · 프로는 협회 규정 확인', defaultWeigh: 'sameDay',
    classes: { M: [c('핀', 48), c('플라이', 51), c('밴텀', 54), c('페더', 57), c('라이트', 60), c('라이트웰터', 63.5), c('웰터', 67), c('라이트미들', 71), c('미들', 75), c('라이트헤비', 80), c('크루저', 86), c('헤비', 92)], F: k(48, 50, 54, 57, 60, 66, 75, 81) } },
  { id: 'bjj', name: '주짓수', short: 'BJJ', note: '도복 포함 계체(IBJJF 어덜트 기준)', defaultWeigh: 'sameDay',
    classes: { M: [c('루스터', 57.5), c('라이트페더', 64), c('페더', 70), c('라이트', 76), c('미들', 82.3), c('미디엄헤비', 88.3), c('헤비', 94.3), c('슈퍼헤비', 100.5)], F: [c('루스터', 48.5), c('라이트페더', 53.5), c('페더', 58.5), c('라이트', 64), c('미들', 69), c('미디엄헤비', 74), c('헤비', 79.3)] } },
  { id: 'mma', name: 'MMA', short: 'MMA', note: '통합 룰 체급 기준 · 대부분 전일 계체', defaultWeigh: 'dayBefore',
    classes: { M: [c('플라이', 56.7), c('밴텀', 61.2), c('페더', 65.8), c('라이트', 70.3), c('웰터', 77.1), c('미들', 83.9), c('라이트헤비', 93), c('헤비', 120.2)], F: [c('스트로', 52.2), c('플라이', 56.7), c('밴텀', 61.2), c('페더', 65.8)] } },
  { id: 'judo', name: '유도', short: 'JUDO', note: '국제유도연맹 체급 기준', defaultWeigh: 'dayBefore',
    classes: { M: k(60, 66, 73, 81, 90, 100), F: k(48, 52, 57, 63, 70, 78) } },
  { id: 'muaythai', name: '무에타이', short: 'MT', note: '아마추어(IFMA) 체급 기준', defaultWeigh: 'sameDay',
    classes: { M: k(51, 54, 57, 60, 63.5, 67, 71, 75, 81, 86), F: k(45, 48, 51, 54, 57, 60, 63.5, 67) } },
  { id: 'bodyprofile', name: '바디프로필', short: 'BODY', note: '체급 없음 · 촬영일 기준 목표 체중 직접 입력', defaultWeigh: 'sameDay', classes: { M: [], F: [] } },
];
export function sportOf(id: SportId): Sport { return SPORTS.find((s) => s.id === id) || SPORTS[0]; }

export interface Plan {
  sport: SportId; weighType: WeighType; sex: Sex; age: number; heightCm: number; trainingPerWeek: number;
  startKg: number; currentKg: number; targetKg: number; weighInAt: string; startDate: string; weightClass?: string; waterLoading: boolean;
}
export const weighDateOf = (p: Plan) => p.weighInAt.slice(0, 10);
export const daysLeftOf = (p: Plan, from: string = todayYmd()) => diffDays(from, weighDateOf(p));

export function calcBmr(kg: number, cm: number, age: number, sex: Sex): number { return 10 * kg + 6.25 * cm - 5 * age + (sex === 'M' ? 5 : -161); }
export function activityFactor(t: number): number { if (t <= 0) return 1.2; if (t <= 2) return 1.375; if (t <= 4) return 1.55; if (t <= 6) return 1.725; return 1.9; }

export interface Difficulty { label: string; level: 0 | 1 | 2 | 3 }
export function difficultyOf(w: number): Difficulty {
  if (w <= 1.0) return { label: '여유', level: 0 };
  if (w <= 1.5) return { label: '적정', level: 1 };
  if (w <= 2.5) return { label: '고강도', level: 2 };
  return { label: '위험', level: 3 };
}
export interface LossStats { lossKg: number; lossPct: number; weeklyPct: number; perDayKg: number; daysLeft: number; difficulty: Difficulty }
export function lossStats(cur: number, target: number, daysLeft: number): LossStats {
  const lossKg = Math.max(0, cur - target); const d = Math.max(daysLeft, 1);
  const lossPct = cur > 0 ? (lossKg / cur) * 100 : 0; const weeklyPct = lossPct / (d / 7);
  return { lossKg, lossPct, weeklyPct, perDayKg: lossKg / d, daysLeft, difficulty: difficultyOf(weeklyPct) };
}

export interface Warning { level: 'warn' | 'danger'; text: string }
export function safetyWarnings(cur: number, target: number, daysLeft: number, wt: WeighType): Warning[] {
  const out: Warning[] = [];
  if (!(cur > 0 && target > 0)) return out;
  const s = lossStats(cur, target, daysLeft);
  if (daysLeft <= 0) out.push({ level: 'danger', text: '계체 일시가 오늘이거나 이미 지났어요. 날짜를 다시 확인해 주세요.' });
  if (target > cur) out.push({ level: 'warn', text: '목표 체중이 현재보다 높아요. 증량 플랜은 이번 버전에서 지원하지 않아요.' });
  if (s.weeklyPct > 1.5) out.push({ level: s.weeklyPct > 2.5 ? 'danger' : 'warn', text: '주당 감량 폭 ' + s.weeklyPct.toFixed(1) + '% — 권장 상한(체중의 1.5%/주)을 넘었어요. 계체일을 늦추거나 체급 상향을 검토하세요.' });
  if (wt === 'sameDay' && daysLeft <= 7 && s.lossPct > 3) out.push({ level: 'danger', text: '당일 계체인데 ' + Math.max(daysLeft, 0) + '일 안에 ' + s.lossPct.toFixed(1) + '%(' + s.lossKg.toFixed(1) + 'kg) 감량은 무리예요. 계체 후 회복 시간이 짧아 탈수 감량은 경기력·건강에 치명적이에요.' });
  if (s.lossPct > 10) out.push({ level: 'danger', text: '총 감량 ' + s.lossPct.toFixed(1) + '% — 10%를 넘는 감량은 체급 상향을 강력히 권장해요.' });
  else if (wt === 'dayBefore' && daysLeft <= 7 && s.lossPct > 6) out.push({ level: 'danger', text: '7일 안에 6% 넘는 감량은 전일 계체라도 위험해요. 전문 코치·의료진과 꼭 상의하세요.' });
  return out;
}

export interface Targets { kcal: number; protein: number; carbs: number; fat: number; waterMl: number; sodiumG: number }
export interface BaseTargets extends Targets { bmr: number; tdee: number; deficit: number }
export function baseTargets(p: Plan): BaseTargets {
  const kg = p.currentKg; const bmr = calcBmr(kg, p.heightCm, p.age, p.sex); const tdee = bmr * activityFactor(p.trainingPerWeek);
  const d = Math.max(daysLeftOf(p), 1); const perDay = Math.max(0, kg - p.targetKg) / d;
  const deficit = Math.min(750, Math.max(300, perDay * 7700 * 0.6));
  const floor = Math.max(bmr, p.sex === 'M' ? 1500 : 1200);
  const kcal0 = Math.max(tdee - deficit, floor);
  const protein = 2.2 * kg, fat = 0.8 * kg; const carbs = Math.max(80, (kcal0 - protein * 4 - fat * 9) / 4);
  const kcal = protein * 4 + carbs * 4 + fat * 9;
  return { bmr, tdee, deficit: tdee - kcal, kcal, protein, carbs, fat, waterMl: 40 * kg, sodiumG: 2.0 };
}

export type PhaseId = 'base' | 'build' | 'fightEarly' | 'final' | 'weighIn' | 'recovery';
export const PHASES: Record<PhaseId, { name: string; range: string; desc: string }> = {
  base: { name: '일반 감량기', range: 'D-14 이상', desc: '체지방 위주로 주당 1.0~1.5% 완만하게. 고단백, 충분한 수분.' },
  build: { name: '감량 집중기', range: 'D-13 ~ D-7', desc: '탄수화물을 10% 정도 줄이고 아침 체중으로 페이스를 매일 점검.' },
  fightEarly: { name: '시합 주간 초반', range: 'D-6 ~ D-3', desc: '탄수화물 단계적 축소, 저섬유질 전환. 전일 계체는 수분 로딩 옵션.' },
  final: { name: '계체 직전', range: 'D-2 ~ D-1', desc: '가볍고 소화 빠른 소량 식사, 저나트륨. 사우나·땀복 감량 금지.' },
  weighIn: { name: '계체일', range: 'D-Day', desc: '계체 통과 직후 리커버리 플랜 시작.' },
  recovery: { name: '리커버리', range: '계체 후', desc: '수분·전해질·탄수화물을 시간대별로 분할 보충.' },
};
export function phaseOf(d: number): PhaseId { if (d < 0) return 'recovery'; if (d === 0) return 'weighIn'; if (d <= 2) return 'final'; if (d <= 6) return 'fightEarly'; if (d <= 13) return 'build'; return 'base'; }
export function dayLabel(d: number): string {
  if (d < 0) return '계체 완료 · 리커버리';
  if (d === 0) return 'D-Day · 계체일';
  const ph = phaseOf(d);
  return 'D-' + d + ' · ' + (ph === 'fightEarly' ? '시합 주간' : PHASES[ph].name);
}

export function dailyTargets(p: Plan, date: string): Targets & { phase: PhaseId; daysLeft: number } {
  const b = baseTargets(p); const d = diffDays(date, weighDateOf(p)); const ph = phaseOf(d); const kg = p.currentKg; const same = p.weighType === 'sameDay';
  // Water loading is never applied below 18, even if an old saved plan has it on (DEC-219).
  p = waterLoadingAllowed(p) ? p : { ...p, waterLoading: false };
  let protein = b.protein, fat = b.fat, carbs = b.carbs, water = b.waterMl, na = b.sodiumG;
  if (ph === 'build') carbs = b.carbs * 0.9;
  if (ph === 'fightEarly') {
    const f = (same ? { 6: 0.9, 5: 0.85, 4: 0.8, 3: 0.75 } : { 6: 0.8, 5: 0.65, 4: 0.5, 3: 0.4 }) as Record<number, number>;
    carbs = Math.max(same ? 100 : 60, b.carbs * (f[d] ?? 0.7));
    if (!same && p.waterLoading) { water = 80 * kg; na = 2.5; } else { na = 2.0; }
  }
  if (ph === 'final') {
    carbs = Math.max(same ? 90 : 50, b.carbs * (same ? 0.6 : 0.3)); fat = 0.6 * kg; protein = 1.8 * kg; na = same ? 1.5 : 1.0;
    water = !same && p.waterLoading ? (d === 2 ? 40 : 20) * kg : (same ? 40 : 35) * kg;
  }
  if (ph === 'weighIn' || ph === 'recovery') { carbs = Math.max(b.carbs, 6 * kg); na = 2.5; water = 50 * kg; }
  return { kcal: protein * 4 + carbs * 4 + fat * 9, protein, carbs, fat, waterMl: water, sodiumG: na, phase: ph, daysLeft: d };
}

export function plannedWeight(p: Plan, date: string): number {
  const total = diffDays(p.startDate, weighDateOf(p)); if (total <= 0) return p.targetKg;
  const r = Math.min(1, Math.max(0, diffDays(p.startDate, date) / total));
  return p.startKg + (p.targetKg - p.startKg) * r;
}
export type Pace = '빠름' | '적정' | '지연';
export function paceOf(actual: number, planned: number): Pace { const diff = actual - planned; if (diff > 0.3) return '지연'; if (diff < -0.5) return '빠름'; return '적정'; }

export function coachLine(pace: Pace | null, ph: PhaseId, wt: WeighType, diff: number | null): string {
  if (ph === 'recovery') return '계체 완료! 리커버리 탭에서 수분·탄수화물 보충 타임라인을 확인하세요.';
  if (ph === 'weighIn') return '계체 당일이에요. 통과 직후 리커버리 플랜을 바로 시작하세요.';
  if (pace == null || diff == null) return '기상 직후 공복 체중을 기록하면 계획 대비 페이스를 바로 알려드려요.';
  if (pace === '지연') return '계획보다 ' + diff.toFixed(1) + 'kg 무거워요. ' + (ph === 'final' ? '나트륨·식사량을 가볍게 조절하되 굶거나 땀복 감량은 피하세요.' : '간식·국물 음식을 줄이고 단백질 위주로 오늘 칼로리 목표를 지켜요.') + (wt === 'sameDay' ? ' 당일 계체라 막판 탈수는 금지예요.' : '');
  if (pace === '빠름') return '계획보다 ' + Math.abs(diff).toFixed(1) + 'kg 빨라요. 너무 빠른 감량은 근손실·컨디션 저하로 이어지니 탄수화물을 조금 더 챙기세요.';
  return '페이스 적정! 지금처럼 ' + (ph === 'fightEarly' ? '저섬유질 전환과 탄수화물 단계 축소를' : ph === 'final' ? '가벼운 소량 식사와 저나트륨을' : '고단백 식단과 충분한 수분을') + ' 유지하세요.';
}

export function waterLoadingAllowed(p: Pick<Plan, 'age'>): boolean { return typeof p.age === 'number' && p.age >= 18; }

export function fightWeekGuide(d: number, wt: WeighType, waterLoading: boolean): { title: string; items: string[] } {
  const same = wt === 'sameDay';
  if (d >= 3) {
    const items = ['탄수화물 단계적 축소 — 오늘 목표 탄수화물(g)은 대시보드에서 확인', '저섬유질 전환: 현미·잡곡 → 흰쌀, 생채소 대신 익힌 채소 소량', '단백질은 체중 kg당 2g 이상 유지 (닭가슴살·계란·흰살생선)', '훈련 강도는 유지, 볼륨은 줄이고 수면 8시간 확보'];
    if (same) items.push('수분은 kg당 40 mL 꾸준히 — 수분 로딩·탈수 감량 금지', '나트륨은 2g 내외로 완만하게만 조절');
    else if (waterLoading) items.push('수분 로딩: 체중 kg당 80 mL를 하루 종일 분할 섭취 (코치 지도 하)', '나트륨은 평소 수준(2~2.5g) 유지 — 갑자기 끊지 않기');
    else items.push('수분은 kg당 40 mL 유지 (수분 로딩 옵션은 추이 탭에서 선택)');
    return { title: 'D-' + d + ' · 시합 주간 초반', items };
  }
  const items = ['가볍고 소화 빠른 소량 식사 4~5회 (흰쌀죽, 바나나, 계란, 흰살생선)', '저나트륨 1~1.5g: 국물·젓갈·라면·가공식품 피하기', '아침·취침 전 체중을 재서 남은 폭 확인', '사우나·땀복·이뇨제 등 급속 탈수 감량 금지'];
  if (same) items.push('수분은 평소처럼 마시기 — 갈증을 참지 않기', '계체 당일 아침은 소량 식사 후 계체, 직후 리커버리 탭 실행');
  else if (waterLoading) items.push(d === 2 ? '수분을 kg당 40 mL로 줄이기' : '수분 kg당 20 mL, 계체 후 즉시 리커버리 탭 실행');
  else items.push('수분 kg당 35 mL 유지, 계체 후 즉시 리커버리 탭 실행');
  return { title: 'D-' + d + ' · 계체 직전', items };
}

export interface RefuelRow { label: string; fluidMl: number; drink: string; carbsG: number; food: string }
export function refuelPlan(lostKg: number, hours: number, bodyKg: number) {
  const lost = Math.max(0, lostKg); const h = Math.max(0.5, hours);
  const totalMin = Math.round(lost * 1250), totalMax = Math.round(lost * 1500);
  const short = h <= 3; const slotMin = short ? 30 : 60;
  const windowH = short ? Math.max(0.5, h - 0.5) : Math.max(1, Math.min(h - 2, 14));
  const n = Math.max(1, Math.floor((windowH * 60) / slotMin));
  const cap = short ? 400 : 900;
  const w = Array.from({ length: n }, (_, i) => Math.max(0.5, n - i * 0.6)); const sum = w.reduce((a, b) => a + b, 0);
  const rows: RefuelRow[] = []; let given = 0;
  const shortFoods = ['바나나 1/2개 + 꿀 1스푼', '백설기 1조각', '젤리 또는 이온음료', '카스텔라 1조각'];
  for (let i = 0; i < n; i++) {
    const fluid = Math.min(cap, Math.round((totalMax * w[i]) / sum / 10) * 10); given += fluid;
    const label = i === 0 ? '계체 직후' : short ? '+' + i * 30 + '분' : '+' + i + '시간';
    const drink = i === 0 ? 'ORS(경구수액) 또는 이온음료' : short || i < 3 ? '이온음료 + 물 반반' : '물 위주 + 이온음료 1컵';
    const meal = [4, 8, 12].includes(i);
    const carbsG = short ? 25 : i < 3 ? Math.round(bodyKg * 0.6) : meal ? Math.round(bodyKg * 1.0) : Math.round(bodyKg * 0.3);
    const food = short ? shortFoods[i % 4] : i === 0 ? '바나나 1개 또는 꿀물' : i < 3 ? '백설기·카스텔라 등 흰 떡/빵' : meal ? '흰쌀밥 + 계란/닭가슴살 (기름기 적게)' : '젤리·바나나·쌀과자 소량';
    rows.push({ label, fluidMl: lost > 0 ? fluid : 0, drink, carbsG, food });
  }
  if (lost <= 0) given = 0;
  return { totalMin, totalMax, given, rows, shortfall: lost > 0 && given < totalMin, slotMin, windowH, short };
}
