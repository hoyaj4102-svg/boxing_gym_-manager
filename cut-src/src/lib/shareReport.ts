import type { Pace, Plan } from './calc';
import { dayLabel, sportOf } from './calc';
import { dowLabel, md } from './date';

export interface ShareReportInput {
  plan: Plan;
  today: string;
  dLeft: number;
  am?: number;
  pm?: number;
  planned: number;
  pace: Pace | null;
  kcal: number;
  kcalTarget: number;
  protein: number;
  proteinTarget: number;
  waterMl: number;
  waterTargetMl: number;
}

const kg1 = (n: number) => n.toFixed(1);
const signed = (n: number) => (n >= 0 ? '+' : '') + n.toFixed(1);
const pct = (v: number, t: number) => (t > 0 ? Math.round((v / t) * 100) + '%' : '-');
const L = (ml: number) => (ml / 1000).toFixed(2);

/** 관장님께 카톡으로 보낼 오늘 감량 현황 텍스트 (순수 함수, 서버 전송 없음) */
export function buildCoachReport(i: ShareReportInput): string {
  const { plan } = i;
  const sport = sportOf(plan.sport).name;
  const weigh = plan.weighType === 'sameDay' ? '당일 계체' : '전일 계체';
  const wt = i.am ?? i.pm;
  const lines: string[] = [];
  lines.push('[시합 감량 케어] ' + md(i.today) + '(' + dowLabel(i.today) + ') 오늘 현황');
  lines.push('종목: ' + sport + ' · ' + (plan.weightClass || '목표 ' + kg1(plan.targetKg) + 'kg') + ' · ' + weigh);
  lines.push('계체: ' + dayLabel(i.dLeft) + ' · ' + md(plan.weighInAt) + ' ' + plan.weighInAt.slice(11, 16));
  lines.push('');
  if (wt != null) {
    const diff = wt - i.planned;
    const basis = i.am != null ? '아침' : '취침 전';
    lines.push('오늘 체중(' + basis + '): ' + kg1(wt) + 'kg');
    lines.push('계획 체중: ' + kg1(i.planned) + 'kg (차이 ' + signed(diff) + 'kg)');
    lines.push('페이스: ' + (i.pace ?? '적정'));
  } else {
    lines.push('오늘 체중: 미기록');
    lines.push('계획 체중: ' + kg1(i.planned) + 'kg');
    lines.push('페이스: 체중 기록 후 판정');
  }
  if (i.am != null && i.pm != null) lines.push('취침 전 체중: ' + kg1(i.pm) + 'kg');
  const cur = wt ?? plan.currentKg;
  lines.push('남은 감량: ' + kg1(Math.max(0, cur - plan.targetKg)) + 'kg (목표 ' + kg1(plan.targetKg) + 'kg)' + (wt == null ? ' · 최근 체중 기준' : ''));
  lines.push('');
  lines.push('칼로리: ' + Math.round(i.kcal).toLocaleString('ko-KR') + ' / ' + Math.round(i.kcalTarget).toLocaleString('ko-KR') + ' kcal (' + pct(i.kcal, i.kcalTarget) + ')');
  lines.push('단백질: ' + Math.round(i.protein) + ' / ' + Math.round(i.proteinTarget) + ' g (' + pct(i.protein, i.proteinTarget) + ')');
  lines.push('수분: ' + L(i.waterMl) + ' / ' + L(i.waterTargetMl) + ' L (' + pct(i.waterMl, i.waterTargetMl) + ')');
  return lines.join('\n');
}
