import type { DraftItem, FoodItem, Nutri, Slot } from './types';
import { uid, r1 } from './date';

export interface Food { id: string; name: string; aliases: string[]; unit: string; serving: number; kcal: number; p: number; c: number; f: number; na: number; cat: string }
const F = (id: string, name: string, aliases: string[], unit: string, serving: number, kcal: number, p: number, c: number, f: number, na: number, cat: string): Food => ({ id, name, aliases, unit, serving, kcal, p, c, f, na, cat });

// 1회 제공량 기준 추정치 (편의점·식약처 공개 영양정보를 참고한 대표값)
export const FOODS: Food[] = [
  F('chicken', '닭가슴살', ['닭가슴', '훈제닭가슴살', '수비드닭가슴살'], '팩', 100, 110, 23, 1, 1.5, 450, '감량식'),
  F('chicken-sausage', '닭가슴살 소시지', ['닭가슴살소시지', '닭소시지'], '개', 70, 90, 12, 4, 3, 400, '감량식'),
  F('chicken-salad', '닭가슴살 샐러드', ['닭가슴살샐러드', '치킨샐러드'], '팩', 200, 180, 20, 10, 6, 550, '편의점'),
  F('salad', '샐러드', ['야채샐러드', '그린샐러드'], '팩', 150, 80, 3, 10, 3, 200, '편의점'),
  F('rice', '흰쌀밥', ['햇반', '흰밥', '공기밥', '백미밥', '쌀밥', '밥'], '공기', 210, 315, 5, 69, 0.5, 10, '한식'),
  F('brown', '현미밥', ['현미햇반', '잡곡밥'], '공기', 210, 300, 6, 63, 2, 5, '감량식'),
  F('tri', '삼각김밥', ['삼김'], '개', 110, 190, 4, 37, 3, 450, '편의점'),
  F('kimbap', '김밥', ['참치김밥', '야채김밥'], '줄', 250, 480, 12, 75, 14, 1100, '한식'),
  F('egg', '삶은 계란', ['삶은계란', '구운계란', '계란', '달걀', '맥반석계란'], '개', 50, 75, 6, 0.5, 5, 65, '감량식'),
  F('sundae-gukbap', '순대국밥', ['순대국'], '그릇', 700, 700, 35, 70, 28, 2500, '한식'),
  F('kimchi-jjigae', '김치찌개', [], '그릇', 400, 250, 15, 12, 15, 1900, '한식'),
  F('doenjang', '된장찌개', ['된장국'], '그릇', 400, 180, 12, 12, 8, 1700, '한식'),
  F('bibimbap', '비빔밥', ['돌솥비빔밥'], '그릇', 450, 600, 20, 90, 16, 1300, '한식'),
  F('jeyuk', '제육볶음', ['제육'], '인분', 200, 450, 25, 18, 30, 1300, '한식'),
  F('dakgalbi', '닭갈비', [], '인분', 300, 450, 35, 25, 22, 1500, '한식'),
  F('beef', '소고기 우둔살', ['소고기', '우둔살', '홍두깨살'], '인분', 100, 150, 22, 0, 6, 60, '감량식'),
  F('salmon', '연어', ['연어구이', '훈제연어'], '인분', 100, 200, 20, 0, 13, 60, '감량식'),
  F('tofu', '두부', ['순두부'], '모', 300, 240, 24, 6, 14, 20, '한식'),
  F('kimchi', '김치', ['배추김치', '깍두기'], '접시', 50, 15, 1, 2, 0.3, 300, '한식'),
  F('sweetpotato', '고구마', ['군고구마', '찐고구마'], '개', 150, 195, 2, 46, 0.2, 15, '감량식'),
  F('banana', '바나나', [], '개', 120, 105, 1.3, 27, 0.4, 1, '간식'),
  F('apple', '사과', [], '개', 200, 105, 0.5, 28, 0.3, 2, '간식'),
  F('greek', '그릭요거트', ['그릭요구르트', '요거트', '요구르트'], '컵', 100, 95, 9, 6, 4, 40, '감량식'),
  F('oatmeal', '오트밀', ['오트', '귀리'], '컵', 40, 150, 5, 27, 3, 2, '감량식'),
  F('shake', '프로틴 쉐이크', ['프로틴쉐이크', '단백질쉐이크', '프로틴', '쉐이크', '보충제'], '스쿱', 30, 120, 24, 3, 1.5, 120, '감량식'),
  F('protein-bar', '단백질바', ['프로틴바', '에너지바'], '개', 50, 200, 20, 20, 7, 150, '편의점'),
  F('almond', '아몬드', ['견과류', '하루견과'], '줌', 20, 120, 4, 4, 10, 0, '간식'),
  F('milk', '우유', ['흰우유'], '팩', 200, 130, 6, 10, 7, 100, '편의점'),
  F('lowfat-milk', '저지방 우유', ['저지방우유', '무지방우유'], '팩', 200, 85, 6, 10, 2, 110, '편의점'),
  F('ion', '이온음료', ['포카리스웨트', '포카리', '게토레이', '파워에이드', '토레타'], '병', 500, 125, 0, 31, 0, 250, '음료'),
  F('americano', '아메리카노', ['커피', '블랙커피'], '잔', 350, 10, 1, 1, 0, 10, '음료'),
  F('ramen', '라면', ['봉지라면'], '봉', 120, 500, 10, 79, 16, 1800, '배달·분식'),
  F('cup-ramen', '컵라면', ['소컵라면'], '개', 65, 290, 6, 41, 11, 1000, '편의점'),
  F('cupbap', '컵밥', [], '개', 280, 500, 14, 80, 13, 1300, '편의점'),
  F('dosirak', '편의점 도시락', ['도시락'], '개', 400, 750, 25, 100, 25, 1800, '편의점'),
  F('chicken-fried', '후라이드 치킨', ['치킨', '후라이드', '양념치킨'], '조각', 100, 290, 17, 12, 19, 600, '배달·분식'),
  F('tteokbokki', '떡볶이', [], '인분', 300, 480, 10, 100, 5, 1400, '배달·분식'),
  F('jjajang', '짜장면', ['자장면'], '그릇', 650, 750, 20, 120, 20, 2400, '배달·분식'),
  F('pho', '쌀국수', [], '그릇', 600, 450, 20, 70, 7, 2000, '배달·분식'),
  F('tteok', '백설기', ['떡', '인절미', '가래떡'], '조각', 100, 230, 4, 50, 0.5, 150, '간식'),
  F('honey', '꿀', ['꿀물'], '스푼', 20, 60, 0, 17, 0, 1, '간식'),
  F('castella', '카스텔라', [], '조각', 50, 160, 3, 28, 4, 80, '간식'),
];

const UNITS = '개|팩|공기|그릇|인분|컵|봉지|봉|줄|조각|캔|병|장|스쿱|알|모|접시|잔|줌|스푼|큰술|토막|쪽|마리';
const norm = (s: string) => s.replace(/\s+/g, '').toLowerCase();

export function matchFood(seg: string): Food | null {
  const n = norm(seg); let best: Food | null = null; let len = 0;
  for (const f of FOODS) for (const a of [f.name, ...f.aliases]) { const key = norm(a); if (key && n.includes(key) && key.length > len) { best = f; len = key.length; } }
  return best;
}

const KN: Record<string, number> = { '한': 1, '두': 2, '세': 3, '네': 4, '다섯': 5 };
export function parseQty(seg: string, food: Food): { factor: number; label: string } {
  const s = ' ' + seg.replace(/\s+/g, ' ') + ' ';
  let m = s.match(/(\d+)\s*\/\s*(\d+)/);
  if (m) return { factor: Number(m[1]) / Number(m[2]), label: m[1] + '/' + m[2] + food.unit };
  m = s.match(/(\d+(?:\.\d+)?)\s*(kg|g|그램|ml|mL|ML|리터|l|L)(?![a-zA-Z])/);
  if (m) {
    const v = parseFloat(m[1]); const u = m[2];
    const amt = u === 'kg' || u === '리터' || u === 'l' || u === 'L' ? v * 1000 : v;
    return { factor: amt / food.serving, label: v + (u === '그램' ? 'g' : u) };
  }
  m = s.match(new RegExp('(\\d+(?:\\.\\d+)?)\\s*(' + UNITS + ')?'));
  if (m) { const v = parseFloat(m[1]); return { factor: v, label: v + (m[2] || food.unit) }; }
  m = s.match(new RegExp('반\\s*(' + UNITS + ')'));
  if (m || /\s반\s/.test(s)) return { factor: 0.5, label: '반 ' + (m ? m[1] : food.unit) };
  m = s.match(new RegExp('(다섯|한|두|세|네)\\s*(' + UNITS + ')'));
  if (m) return { factor: KN[m[1]], label: KN[m[1]] + m[2] };
  return { factor: 1, label: '1' + food.unit };
}

const zero = (): Nutri => ({ kcal: 0, protein: 0, carbs: 0, fat: 0, sodiumMg: 0 });
export function itemFromFood(f: Food, factor: number, label: string): DraftItem {
  return { id: uid(), name: f.name, qtyLabel: label, matched: true, mult: 1, base: { kcal: f.kcal * factor, protein: f.p * factor, carbs: f.c * factor, fat: f.f * factor, sodiumMg: f.na * factor } };
}
export function analyzeText(text: string): DraftItem[] {
  const segs = text.split(/[,，、\n+]|\s(?:그리고|와|과|랑|하고)\s/).map((s) => s.trim()).filter(Boolean);
  return segs.map((seg) => {
    const f = matchFood(seg);
    if (!f) return { id: uid(), name: seg, qtyLabel: '직접 입력', matched: false, mult: 1, base: zero() };
    const q = parseQty(seg, f); return itemFromFood(f, q.factor, q.label);
  });
}
export function draftValues(d: DraftItem): Nutri {
  return { kcal: Math.round(d.base.kcal * d.mult), protein: r1(d.base.protein * d.mult), carbs: r1(d.base.carbs * d.mult), fat: r1(d.base.fat * d.mult), sodiumMg: Math.round(d.base.sodiumMg * d.mult) };
}
export function draftToItem(d: DraftItem): FoodItem {
  const v = draftValues(d); const ml = d.mult === 1 ? '' : ' ×' + d.mult;
  return { id: uid(), name: d.name, qtyLabel: d.qtyLabel + ml, matched: d.matched, ...v };
}
export function sumNutri(list: Nutri[]): Nutri {
  const t = zero(); for (const i of list) { t.kcal += i.kcal; t.protein += i.protein; t.carbs += i.carbs; t.fat += i.fat; t.sodiumMg += i.sodiumMg; } return t;
}
const PHOTO: Record<Slot, string[]> = {
  '아침': ['greek', 'banana', 'egg', 'oatmeal', 'shake', 'sweetpotato'],
  '점심': ['chicken', 'brown', 'salad', 'tri', 'kimbap', 'dosirak'],
  '저녁': ['beef', 'rice', 'tofu', 'salmon', 'chicken-salad', 'kimchi'],
  '간식': ['protein-bar', 'banana', 'sweetpotato', 'almond', 'shake', 'greek'],
};
export function photoSuggestions(slot: Slot): Food[] { return PHOTO[slot].map((id) => FOODS.find((f) => f.id === id)!).filter(Boolean); }
export const foodById = (id: string) => FOODS.find((f) => f.id === id)!;
