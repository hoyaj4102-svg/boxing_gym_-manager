import { useState } from 'react';
import { useStore } from '../store';
import { refuelPlan } from '../lib/calc';
import { Disclaimer, Icon, PageHeader } from '../components/ui';

const CAUTIONS = [
  '계체 직후 첫 30분: ORS·이온음료를 한 모금씩, 한 번에 벌컥 마시지 않기',
  '고지방(튀김·치킨·피자)·고섬유질(생채소·현미·콩) 음식 피하기',
  '처음 먹어 보는 음식·보충제는 금지 — 평소 먹던 것만',
  '카페인·탄산음료 과다 섭취 피하기 (복부 팽만·이뇨)',
  '당일 계체: 15~30분 간격 소량 분할, 한 번에 400 mL 이하',
  '소변이 연한 노란색이 될 때까지 꾸준히 보충',
  '어지럼증·구토·심한 경련이 있으면 즉시 섭취를 멈추고 의료진 호출',
];

export default function Refuel() {
  const { state, toggleCheck } = useStore();
  const plan = state.plan;
  const [lost, setLost] = useState('2.0');
  const [hours, setHours] = useState(plan?.weighType === 'sameDay' ? '2' : '20');
  const [body, setBody] = useState(String(plan?.targetKg ?? 65));
  const r = refuelPlan(parseFloat(lost) || 0, parseFloat(hours) || 0, parseFloat(body) || 65);
  const totalCarb = r.rows.reduce((a, x) => a + x.carbsG, 0);

  return (
    <div className="page">
      <PageHeader title="계체 후 리커버리" sub="빠진 수분을 시간대별로 나눠 안전하게 되돌려요" />
      <Disclaimer compact />
      <section className="card">
        <div className="mini-label">경기까지 남은 시간 프리셋</div>
        <div className="seg">
          <button data-testid="preset-20" className={hours === '20' ? 'on' : ''} onClick={() => setHours('20')}>전일 계체 20시간</button>
          <button data-testid="preset-2" className={hours === '2' ? 'on' : ''} onClick={() => setHours('2')}>당일 계체 2시간</button>
        </div>
        <div className="field-row three">
          <label className="field"><span>수분 감량 폭</span><div className="input-unit"><input data-testid="refuel-lost" type="number" inputMode="decimal" step="0.1" value={lost} onChange={(e) => setLost(e.target.value)} /><em>kg</em></div></label>
          <label className="field"><span>남은 시간</span><div className="input-unit"><input data-testid="refuel-hours" type="number" inputMode="decimal" step="0.5" value={hours} onChange={(e) => setHours(e.target.value)} /><em>시간</em></div></label>
          <label className="field"><span>계체 체중</span><div className="input-unit"><input data-testid="refuel-body" type="number" inputMode="decimal" step="0.1" value={body} onChange={(e) => setBody(e.target.value)} /><em>kg</em></div></label>
        </div>
      </section>

      <section className="card result" data-testid="refuel-summary">
        <div className="calc-big">
          <div><small>수분 보충 목표</small><b data-testid="refuel-total">{(r.totalMin / 1000).toFixed(1)}~{(r.totalMax / 1000).toFixed(1)} L</b></div>
          <div><small>계획 보충량</small><b>{(r.given / 1000).toFixed(1)} L</b></div>
          <div><small>탄수화물</small><b>{totalCarb} g</b></div>
          <div><small>보충 구간</small><b>{r.short ? r.rows.length * 30 + '분' : r.rows.length + '시간'}</b></div>
        </div>
        <p className="hint">감량분의 125~150%를 {r.short ? '30분' : '1시간'} 단위로 나눠 마셔요. 경기 직전 {r.short ? '30분' : '2시간'}은 위를 비워 두도록 계획에서 뺐어요.</p>
        {r.shortfall && <div className="warn danger" data-testid="refuel-shortfall"><Icon name="alert" size={18} /><span>남은 시간 안에 안전하게 마실 수 있는 양({(r.given / 1000).toFixed(1)} L)이 권장 최소량보다 적어요. 억지로 마시지 말고, 다음 시합부터는 수분 감량 폭을 줄이세요.</span></div>}
      </section>

      <section className="card">
        <h3>{r.short ? '30분' : '1시간'} 단위 타임라인</h3>
        {parseFloat(lost) > 0 ? (
          <ol className="timeline" data-testid="refuel-timeline">
            {r.rows.map((row, i) => (
              <li key={i} data-testid="refuel-row">
                <div className="tl-time">{row.label}</div>
                <div className="tl-body">
                  <div className="tl-fluid"><Icon name="drop" size={15} /><b>{row.fluidMl} mL</b> {row.drink}</div>
                  <div className="tl-food">탄수화물 {row.carbsG}g · {row.food}</div>
                </div>
              </li>
            ))}
          </ol>
        ) : <p className="empty">수분 감량 폭(kg)을 입력하면 타임라인이 만들어져요.</p>}
      </section>

      <section className="card">
        <h3>복통·경련 예방 체크리스트</h3>
        <ul className="checklist">
          {CAUTIONS.map((c, i) => (
            <li key={i}><label><input type="checkbox" checked={!!state.checklist['refuel-' + i]} onChange={() => toggleCheck('refuel-' + i)} /><span>{c}</span></label></li>
          ))}
        </ul>
      </section>
      <Disclaimer />
    </div>
  );
}
