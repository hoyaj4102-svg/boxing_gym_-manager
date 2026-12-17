import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { SPORTS, sportOf, lossStats, safetyWarnings, type SportId, type WeighType, type Sex } from '../lib/calc';
import { addDays, diffDays, md, todayYmd } from '../lib/date';
import { Disclaimer, PageHeader, WarningList } from '../components/ui';

export default function Calculator() {
  const nav = useNavigate();
  const [sport, setSport] = useState<SportId>('boxing');
  const [sex, setSex] = useState<Sex>('M');
  const [type, setType] = useState<WeighType>('sameDay');
  const [cur, setCur] = useState('70');
  const [target, setTarget] = useState('67');
  const [date, setDate] = useState(addDays(todayYmd(), 28));
  const s = sportOf(sport);
  const c = parseFloat(cur), t = parseFloat(target);
  const days = diffDays(todayYmd(), date);
  const ok = c > 30 && t > 30 && c < 250 && t < 250;
  const st = ok ? lossStats(c, t, days) : null;
  const warns = ok ? safetyWarnings(c, t, days, type) : [];
  const weeksComfy = st ? Math.ceil(st.lossPct / 1.0) : 0;
  const weeksMin = st ? Math.ceil(st.lossPct / 1.5) : 0;
  const verdict = !st ? '' : st.lossKg === 0 ? '이미 목표 체중 이하예요. 컨디션 유지에 집중하세요.' : st.difficulty.level <= 1 ? '안전 범위 안이에요. 지금 시작하면 무리 없이 맞출 수 있어요.' : st.difficulty.level === 2 ? '빠듯해요. 식단을 바로 시작하고 아침 체중을 매일 체크하세요.' : '이 일정은 위험해요. 체급 상향이나 다음 대회를 검토하세요.';

  return (
    <div className="page">
      <PageHeader title="무료 감량 계산기" sub="가입 없이 D-day 체급·감량 가능 여부를 바로 확인" />
      <section className="card">
        <div className="chips scroll">
          {SPORTS.map((x) => <button key={x.id} data-testid={'calc-sport-' + x.id} className={'chip' + (sport === x.id ? ' on' : '')} onClick={() => { setSport(x.id); setType(x.defaultWeigh); }}>{x.name}</button>)}
        </div>
        <div className="seg">
          <button className={sex === 'M' ? 'on' : ''} onClick={() => setSex('M')}>남성</button>
          <button className={sex === 'F' ? 'on' : ''} onClick={() => setSex('F')}>여성</button>
        </div>
        <div className="field-row">
          <label className="field"><span>현재 체중</span><div className="input-unit"><input data-testid="calc-cur" type="number" inputMode="decimal" step="0.1" value={cur} onChange={(e) => setCur(e.target.value)} /><em>kg</em></div></label>
          <label className="field"><span>목표 체중</span><div className="input-unit"><input data-testid="calc-target" type="number" inputMode="decimal" step="0.1" value={target} onChange={(e) => setTarget(e.target.value)} /><em>kg</em></div></label>
        </div>
        {s.classes[sex].length > 0 && (
          <div className="chips scroll">
            {s.classes[sex].map((wc) => <button key={wc.label + wc.kg} className={'chip sm' + (t === wc.kg ? ' on' : '')} onClick={() => setTarget(String(wc.kg))}>{wc.label === wc.kg + 'kg급' ? wc.label : wc.label + ' ' + wc.kg}</button>)}
          </div>
        )}
        <div className="field-row">
          <label className="field"><span>계체일</span><input data-testid="calc-date" type="date" value={date} min={todayYmd()} onChange={(e) => setDate(e.target.value)} /></label>
          <label className="field"><span>계체 유형</span>
            <select data-testid="calc-type" value={type} onChange={(e) => setType(e.target.value as WeighType)}>
              <option value="sameDay">당일 계체</option>
              <option value="dayBefore">전일 계체</option>
            </select>
          </label>
        </div>
      </section>

      {st && (
        <section className="card result" data-testid="calc-result">
          <div className="calc-big">
            <div><small>D-day</small><b data-testid="calc-dday">D-{Math.max(days, 0)}</b></div>
            <div><small>감량 필요</small><b>{st.lossKg.toFixed(1)}kg</b></div>
            <div><small>주당 감량률</small><b>{st.weeklyPct.toFixed(1)}%</b></div>
            <div><small>난이도</small><b className={'diff diff-' + st.difficulty.level} data-testid="calc-difficulty">{st.difficulty.label}</b></div>
          </div>
          <p className="verdict" data-testid="calc-verdict">{verdict}</p>
          {st.lossKg > 0 && (
            <ul className="calc-notes">
              <li>하루 평균 <b>{Math.round(st.perDayKg * 1000)}g</b> 감량 필요 (총 {st.lossPct.toFixed(1)}%)</li>
              <li>여유 있게 맞추려면 <b>{weeksComfy}주 전</b>({md(addDays(date, -weeksComfy * 7))})부터, 최소 <b>{weeksMin}주 전</b>({md(addDays(date, -weeksMin * 7))})에는 시작 권장</li>
              <li>{type === 'sameDay' ? '당일 계체: 막판 탈수 없이 주간 점진 감량으로만 계산했어요.' : '전일 계체: 마지막 2~3일 수분 조절은 전문 코치 지도 하에서만.'}</li>
            </ul>
          )}
          <WarningList items={warns} />
          <button className="btn primary full" data-testid="calc-start" onClick={() => nav('/onboarding?sport=' + sport + '&sex=' + sex + '&cur=' + c + '&target=' + t + '&date=' + date + '&type=' + type)}>이 조건으로 맞춤 플랜 만들기</button>
        </section>
      )}
      <Disclaimer compact />
    </div>
  );
}
