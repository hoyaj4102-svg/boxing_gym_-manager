import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useStore, latestWeight } from '../store';
import { dayLabel, fightWeekGuide, phaseOf, PHASES, plannedWeight, weighDateOf, type Plan, type PhaseId, waterLoadingAllowed } from '../lib/calc';
import { addDays, diffDays, md, todayYmd } from '../lib/date';
import { Disclaimer, Icon, PageHeader } from '../components/ui';
import type { AppState } from '../store';

function WeightChart({ plan, weights }: { plan: Plan; weights: AppState['weights'] }) {
  const [selD, setSelD] = useState<string | null>(null);
  const W = 358, H = 220, pl = 34, pr = 12, pt = 14, pb = 28;
  const start = plan.startDate, end = weighDateOf(plan), today = todayYmd();
  const total = Math.max(1, diffDays(start, end));
  const pts = Object.entries(weights)
    .map(([d, v]) => ({ d, kg: v.am ?? v.pm }))
    .filter((p): p is { d: string; kg: number } => p.kg != null && diffDays(start, p.d) >= 0 && diffDays(p.d, end) >= 0)
    .sort((a, b) => a.d.localeCompare(b.d));
  const ys = [plan.startKg, plan.targetKg, ...pts.map((p) => p.kg)];
  const minY = Math.floor(Math.min(...ys) - 0.5), maxY = Math.ceil(Math.max(...ys) + 0.5);
  const x = (d: string) => pl + (diffDays(start, d) / total) * (W - pl - pr);
  const y = (kg: number) => pt + ((maxY - kg) / Math.max(0.1, maxY - minY)) * (H - pt - pb);
  const step = Math.max(1, Math.ceil((maxY - minY) / 5));
  const grid: number[] = []; for (let v = minY; v <= maxY; v += step) grid.push(v);
  const sel = pts.find((p) => p.d === selD) || pts[pts.length - 1];
  const tIn = diffDays(start, today) >= 0 && diffDays(today, end) >= 0;
  return (
    <div className="chart-wrap">
      <svg viewBox={'0 0 ' + W + ' ' + H} className="chart" role="img" aria-label="계획 체중 대비 실제 체중 그래프" data-testid="weight-chart">
        {grid.map((g) => (<g key={g}><line x1={pl} x2={W - pr} y1={y(g)} y2={y(g)} className="grid" /><text x={pl - 6} y={y(g) + 4} className="axis" textAnchor="end">{g}</text></g>))}
        <line x1={pl} x2={W - pr} y1={y(plan.targetKg)} y2={y(plan.targetKg)} className="target-line" />
        <text x={W - pr} y={y(plan.targetKg) - 5} className="axis lime" textAnchor="end">목표 {plan.targetKg}</text>
        {tIn && <line x1={x(today)} x2={x(today)} y1={pt} y2={H - pb} className="today-line" />}
        <line x1={x(start)} y1={y(plan.startKg)} x2={x(end)} y2={y(plan.targetKg)} className="plan-line" />
        {pts.length > 1 && <polyline points={pts.map((p) => x(p.d) + ',' + y(p.kg)).join(' ')} className="actual-line" />}
        {pts.map((p) => {
          const off = p.kg - plannedWeight(plan, p.d) > 0.5;
          return <circle key={p.d} cx={x(p.d)} cy={y(p.kg)} r={sel && sel.d === p.d ? 6 : 4} className={'pt' + (off ? ' off' : '')} onClick={() => setSelD(p.d)} data-testid={'pt-' + p.d} />;
        })}
        <text x={pl} y={H - 8} className="axis">{md(start)} 시작</text>
        {tIn && <text x={x(today)} y={H - 8} className="axis" textAnchor="middle">오늘</text>}
        <text x={W - pr} y={H - 8} className="axis red" textAnchor="end">{md(end)} 계체</text>
      </svg>
      <div className="legend"><span><i className="lg-plan" />계획</span><span><i className="lg-act" />실제</span><span><i className="lg-off" />페이스 이탈(+0.5kg↑)</span></div>
      {sel && (
        <div className="chart-info" data-testid="chart-info">
          <b>{md(sel.d)}</b> 실제 {sel.kg.toFixed(1)}kg · 계획 {plannedWeight(plan, sel.d).toFixed(1)}kg · 차이 <b className={sel.kg - plannedWeight(plan, sel.d) > 0.5 ? 'txt-red' : 'txt-lime'}>{(sel.kg - plannedWeight(plan, sel.d) >= 0 ? '+' : '') + (sel.kg - plannedWeight(plan, sel.d)).toFixed(1)}kg</b>
        </div>
      )}
    </div>
  );
}

const GUIDE_PHASES: PhaseId[] = ['base', 'build', 'fightEarly', 'final'];

export default function Progress() {
  const { state, toggleCheck, updatePlan } = useStore();
  const plan = state.plan!;
  const today = todayYmd();
  const weighDate = weighDateOf(plan);
  const dLeft = diffDays(today, weighDate);
  const same = plan.weighType === 'sameDay';
  const lw = latestWeight(state);
  const off = lw ? lw.kg - plannedWeight(plan, lw.d) : null;
  const cur = lw ? lw.kg : plan.currentKg;
  const [fd, setFd] = useState(dLeft >= 1 && dLeft <= 6 ? dLeft : 6);
  const guide = fightWeekGuide(fd, plan.weighType, plan.waterLoading && waterLoadingAllowed(plan));
  const curPhase = phaseOf(dLeft);
  const done = guide.items.filter((_, i) => state.checklist['fw-' + weighDate + '-' + fd + '-' + i]).length;

  return (
    <div className="page">
      <PageHeader title="감량 추이" sub={dayLabel(dLeft)} right={<Link className="btn sm ghost" to="/calculator" data-testid="to-calculator"><Icon name="calc" size={16} />무료 계산기</Link>} />
      <section className="card">
        <div className="trend-sum">
          <div><small>시작</small><b>{plan.startKg.toFixed(1)}</b></div>
          <div className="arrow">→</div>
          <div><small>현재</small><b>{cur.toFixed(1)}</b></div>
          <div className="arrow">→</div>
          <div><small>목표</small><b className="txt-lime">{plan.targetKg.toFixed(1)}</b></div>
          <div className="remain"><small>남은 폭</small><b>{Math.max(0, cur - plan.targetKg).toFixed(1)}kg</b></div>
        </div>
        <WeightChart plan={plan} weights={state.weights} />
        {off != null && off > 0.5 && <div className="warn warn" data-testid="pace-warning"><Icon name="alert" size={18} /><span>최근 기록이 계획보다 {off.toFixed(1)}kg 높아요 — 페이스 이탈. 막판 몰아 빼기보다 오늘부터 칼로리·나트륨 목표를 지켜 차이를 나눠 줄이세요.</span></div>}
        {off != null && off < -1 && <div className="warn warn" data-testid="pace-warning"><Icon name="alert" size={18} /><span>계획보다 {Math.abs(off).toFixed(1)}kg 빠르게 빠지고 있어요. 근손실·컨디션 저하를 막으려면 탄수화물을 조금 늘리세요.</span></div>}
      </section>

      <section className="card">
        <h3>단계별 감량 가이드</h3>
        <ol className="phase-list">
          {GUIDE_PHASES.map((p) => (
            <li key={p} className={curPhase === p ? 'on' : ''}>
              <div className="ph-head"><b>{PHASES[p].name}</b><span>{PHASES[p].range}</span>{curPhase === p && <em>지금</em>}</div>
              <p>{p === 'fightEarly' && same ? '탄수화물을 완만하게(최대 25%) 줄이고 저섬유질로 전환. 당일 계체라 수분 로딩은 사용하지 않아요.' : PHASES[p].desc}</p>
            </li>
          ))}
        </ol>
      </section>

      {same ? (
        <section className="block-card" data-testid="sameday-block">
          <div className="block-title"><Icon name="shield" size={20} />당일 계체 안전장치 작동 중</div>
          <p><b>막판 탈수·수분 로딩 플랜이 차단</b>됐어요. 계체 후 경기까지 1~3시간뿐이라 빠진 수분을 되돌릴 수 없고, 탈수 상태 경기는 부상·실신 위험이 커요.</p>
          <ul>
            <li>주당 체중의 1.0~1.5% 범위로 점진 감량</li>
            <li>수분은 끝까지 kg당 40 mL 유지 — 사우나·땀복·이뇨제 금지</li>
            <li>시합 주간 탄수화물은 완만하게만 줄이고 저섬유질 전환</li>
            <li>남은 폭이 크면 감량 대신 체급 상향을 검토</li>
          </ul>
        </section>
      ) : !waterLoadingAllowed(plan) ? null : (
        <section className="card">
          <div className="card-title-row"><h3>수분 로딩 옵션 (전일 계체)</h3>
            <label className="switch"><input type="checkbox" data-testid="water-loading" checked={plan.waterLoading} onChange={(e) => updatePlan({ waterLoading: e.target.checked })} /><span /></label>
          </div>
          <p className="hint">D-6~D-3에 kg당 80 mL를 마시다 D-2·D-1에 줄여 수분 배출을 유도하는 방식이에요. 계체 후 회복 시간이 충분한 전일 계체에서만, 경험 있는 코치 지도 하에 사용하세요. 켜면 대시보드 수분·나트륨 목표가 자동으로 바뀌어요.</p>
        </section>
      )}

      <section className="card" data-testid="fight-week">
        <div className="card-title-row"><h3>시합 주간 체크리스트</h3><span className="muted">{done}/{guide.items.length}</span></div>
        <div className="fw-tabs">
          {[6, 5, 4, 3, 2, 1].map((d) => (
            <button key={d} data-testid={'fw-' + d} className={(fd === d ? 'on ' : '') + (dLeft === d ? 'now' : '')} onClick={() => setFd(d)}>
              <b>D-{d}</b><small>{md(addDays(weighDate, -d))}</small>
            </button>
          ))}
        </div>
        <div className="fw-title">{guide.title}</div>
        <ul className="checklist">
          {guide.items.map((it, i) => {
            const key = 'fw-' + weighDate + '-' + fd + '-' + i;
            return (
              <li key={key}>
                <label><input type="checkbox" checked={!!state.checklist[key]} onChange={() => toggleCheck(key)} data-testid={'chk-' + fd + '-' + i} /><span>{it}</span></label>
              </li>
            );
          })}
        </ul>
      </section>
      <Disclaimer compact />
    </div>
  );
}
