import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useStore } from '../store';
import { SPORTS, sportOf, safetyWarnings, baseTargets, lossStats, type Plan, type SportId, type WeighType, type Sex, type WeightClass } from '../lib/calc';
import { addDays, diffDays, todayYmd } from '../lib/date';
import { Disclaimer, Icon, Stepper, WarningList } from '../components/ui';
import { MIN_AGE } from '../store';

export default function Onboarding() {
  const { state, setPlan, loadSample, setAge: saveAge } = useStore();
  const nav = useNavigate();
  const [sp] = useSearchParams();
  const ex = state.plan;
  const initSport = (sp.get('sport') as SportId) || ex?.sport || 'boxing';
  const [sport, setSport] = useState<SportId>(initSport);
  const [weighType, setWeighType] = useState<WeighType>((sp.get('type') as WeighType) || ex?.weighType || sportOf(initSport).defaultWeigh);
  const [sex, setSex] = useState<Sex>((sp.get('sex') as Sex) || ex?.sex || 'M');
  const [cur, setCur] = useState(sp.get('cur') || (ex ? String(ex.currentKg) : ''));
  const [target, setTarget] = useState(sp.get('target') || (ex ? String(ex.targetKg) : ''));
  const [cls, setCls] = useState(ex?.weightClass || '');
  const [weighAt, setWeighAt] = useState(sp.get('date') ? sp.get('date') + 'T10:00' : ex?.weighInAt || addDays(todayYmd(), 21) + 'T10:00');
  const [height, setHeight] = useState(ex ? String(ex.heightCm) : '175');
  // No default age: the member must type it (DEC-219). Prefilled from the age check.
  const [age, setAge] = useState(ex ? String(ex.age) : state.age != null ? String(state.age) : '');
  const [train, setTrain] = useState(ex ? ex.trainingPerWeek : 5);
  const [agree, setAgree] = useState(false);

  const s = sportOf(sport);
  const curN = parseFloat(cur), tgtN = parseFloat(target);
  const ageN = age.trim() === '' ? NaN : Number(age);
  const ageOk = Number.isInteger(ageN) && ageN >= MIN_AGE && ageN <= 80;
  const ageMinor = Number.isFinite(ageN) && ageN > 0 && ageN < MIN_AGE;
  const valid = curN > 30 && curN < 200 && tgtN > 30 && tgtN < 200 && weighAt.length >= 10 && ageOk;
  const daysLeft = weighAt ? diffDays(todayYmd(), weighAt.slice(0, 10)) : 0;
  const warnings = valid ? safetyWarnings(curN, tgtN, daysLeft, weighType) : [];
  const draft: Plan | null = valid ? { sport, weighType, sex, age: ageN, heightCm: Number(height) || 175, trainingPerWeek: train, startKg: curN, currentKg: curN, targetKg: tgtN, weighInAt: weighAt, startDate: todayYmd(), weightClass: cls || undefined, waterLoading: ex?.waterLoading ?? false } : null;
  const base = draft ? baseTargets(draft) : null;
  const st = valid ? lossStats(curN, tgtN, daysLeft) : null;
  const canStart = !!draft && agree && daysLeft > 0 && tgtN <= curN;
  const isBody = sport === 'bodyprofile';

  const pickSport = (id: SportId) => { setSport(id); setWeighType(sportOf(id).defaultWeigh); setCls(''); };
  const pickClass = (c: WeightClass) => { setCls(c.label + ' ' + c.kg + 'kg'); setTarget(String(c.kg)); };
  const start = () => { if (!draft || !canStart) return; saveAge(ageN); setPlan(draft); nav('/'); };
  const blockMinor = () => { saveAge(ageN); nav('/age', { replace: true }); };

  return (
    <div className="page onboarding">
      <header className="ob-head">
        <div className="brand">시합 감량 케어</div>
        <h1>시합 날짜부터 알려주세요</h1>
        <p className="page-sub">계체일에서 거꾸로 체중·수분·식단 목표를 짜 드려요.</p>
        <button className="btn ghost sm full" data-testid="sample-btn" onClick={() => { loadSample(); nav('/'); }}>샘플 선수(복싱 D-6)로 바로 체험 →</button>
      </header>

      <section className="card">
        <h3><span className="step">1</span>종목</h3>
        <div className="sport-grid">
          {SPORTS.map((x) => (
            <button key={x.id} data-testid={'sport-' + x.id} className={'sport-btn' + (sport === x.id ? ' on' : '')} onClick={() => pickSport(x.id)}>
              <span className="sport-short">{x.short}</span><span>{x.name}</span>
            </button>
          ))}
        </div>
        <p className="hint">{s.note}</p>
      </section>

      <section className="card">
        <h3><span className="step">2</span>{isBody ? '촬영 기준' : '계체 유형'}</h3>
        <div className="seg2">
          <button data-testid="weigh-dayBefore" className={weighType === 'dayBefore' ? 'on' : ''} onClick={() => setWeighType('dayBefore')} disabled={isBody}>
            <b>전일 계체</b><small>프로·MMA · 회복 시간 약 20시간+</small>
          </button>
          <button data-testid="weigh-sameDay" className={weighType === 'sameDay' ? 'on' : ''} onClick={() => setWeighType('sameDay')}>
            <b>{isBody ? '촬영 당일' : '당일 계체'}</b><small>{isBody ? '수분 조작 없이 점진 감량' : '생활체육·주짓수 · 회복 1~3시간'}</small>
          </button>
        </div>
        {weighType === 'sameDay' && <p className="hint safe">당일 계체는 막판 탈수·수분 로딩을 자동으로 막고 주간 점진 감량으로만 짜 드려요.</p>}
      </section>

      <section className="card">
        <h3><span className="step">3</span>체중 · {isBody ? '촬영' : '계체'} 일시</h3>
        <div className="field-row">
          <label className="field"><span>현재 체중</span><div className="input-unit"><input data-testid="current-kg" type="number" inputMode="decimal" step="0.1" placeholder="예: 66.0" value={cur} onChange={(e) => setCur(e.target.value)} /><em>kg</em></div></label>
          <label className="field"><span>목표 체중</span><div className="input-unit"><input data-testid="target-kg" type="number" inputMode="decimal" step="0.1" placeholder="예: 63.5" value={target} onChange={(e) => { setTarget(e.target.value); setCls(''); }} /><em>kg</em></div></label>
        </div>
        {s.classes[sex].length > 0 && (
          <div className="class-wrap">
            <div className="mini-label">{s.name} {sex === 'M' ? '남자' : '여자'} 체급 프리셋</div>
            <div className="chips scroll">
              {s.classes[sex].map((c) => (
                <button key={c.label + c.kg} data-testid={'class-' + c.kg} className={'chip' + (Number(target) === c.kg ? ' on' : '')} onClick={() => pickClass(c)}>{c.label === c.kg + 'kg급' ? c.label : c.label + ' ' + c.kg}</button>
              ))}
            </div>
          </div>
        )}
        <label className="field"><span>{isBody ? '촬영 일시' : '계체 일시'}</span><input data-testid="weigh-at" type="datetime-local" value={weighAt} min={todayYmd() + 'T00:00'} onChange={(e) => setWeighAt(e.target.value)} /></label>
        <WarningList items={warnings} />
      </section>

      <section className="card">
        <h3><span className="step">4</span>신체 정보 · 훈련량</h3>
        <div className="seg">
          <button data-testid="sex-M" className={sex === 'M' ? 'on' : ''} onClick={() => { setSex('M'); setCls(''); }}>남성</button>
          <button data-testid="sex-F" className={sex === 'F' ? 'on' : ''} onClick={() => { setSex('F'); setCls(''); }}>여성</button>
        </div>
        <div className="field-row">
          <label className="field"><span>키</span><div className="input-unit"><input data-testid="height" type="number" inputMode="numeric" value={height} onChange={(e) => setHeight(e.target.value)} /><em>cm</em></div></label>
          <label className="field"><span>나이</span><div className="input-unit"><input data-testid="age" type="number" inputMode="numeric" required min={MIN_AGE} max={80} placeholder="필수" value={age} onChange={(e) => setAge(e.target.value)} /><em>세</em></div></label>
        </div>
        <div className="field inline"><span>주당 훈련 횟수</span><Stepper value={train} onChange={setTrain} testid="training" /></div>
      </section>

      {base && st && (
        <section className="card result" data-testid="ob-result">
          <h3>맞춤 감량 로드맵</h3>
          <div className="roadmap">
            <div><small>감량 필요</small><b>{st.lossKg.toFixed(1)}kg</b><em>{st.lossPct.toFixed(1)}%</em></div>
            <div><small>남은 기간</small><b>{Math.max(daysLeft, 0)}일</b><em>D-{Math.max(daysLeft, 0)}</em></div>
            <div><small>하루 평균</small><b>{Math.round(st.perDayKg * 1000)}g</b><em>주당 {st.weeklyPct.toFixed(1)}%</em></div>
            <div><small>예상 난이도</small><b className={'diff diff-' + st.difficulty.level} data-testid="difficulty">{st.difficulty.label}</b><em>권장 ≤1.5%/주</em></div>
          </div>
          <div className="metric-grid">
            <div><small>기초대사량(BMR)</small><b>{Math.round(base.bmr).toLocaleString()}</b><em>kcal</em></div>
            <div><small>활동대사량(TDEE)</small><b>{Math.round(base.tdee).toLocaleString()}</b><em>kcal</em></div>
            <div className="hl"><small>일일 목표</small><b data-testid="target-kcal">{Math.round(base.kcal).toLocaleString()}</b><em>kcal</em></div>
            <div><small>단백질</small><b>{Math.round(base.protein)}</b><em>g</em></div>
            <div><small>탄수화물</small><b>{Math.round(base.carbs)}</b><em>g</em></div>
            <div><small>수분</small><b>{(base.waterMl / 1000).toFixed(1)}</b><em>L ({Math.round(base.waterMl).toLocaleString()} mL)</em></div>
            <div><small>나트륨</small><b>{base.sodiumG.toFixed(1)}</b><em>g 이하</em></div>
            <div><small>지방</small><b>{Math.round(base.fat)}</b><em>g</em></div>
          </div>
          <p className="hint">Mifflin-St Jeor 공식 기반 추정치예요. 시합 주간에는 단계별로 탄수화물·수분·나트륨 목표가 자동 조정돼요.</p>
        </section>
      )}

      {ageMinor && (
        <div className="warn danger" data-testid="age-minor-warning"><Icon name="alert" size={18} /><span>만 18세 미만은 시합 감량 케어를 쓸 수 없어요. <button className="link" data-testid="age-minor-confirm" onClick={blockMinor}>안내 보기</button></span></div>
      )}
      <Disclaimer />
      <label className="agree" data-testid="agree">
        <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} />
        <span>본 앱은 의료 조언이 아니며, 감량에 따른 건강상 책임은 본인에게 있음을 이해했습니다. 이상 증상이 있으면 즉시 중단하고 전문가와 상담하겠습니다. (필수)</span>
      </label>
      <button className="btn primary lg full" data-testid="start-plan" disabled={!canStart} onClick={start}>
        {canStart ? '이 플랜으로 시작하기' : !ageOk ? '나이(만 18세 이상)를 입력해 주세요' : !valid ? '체중과 일시를 입력해 주세요' : !agree ? '안전 안내에 동의해 주세요' : '날짜·목표 체중을 확인해 주세요'}
      </button>
      <div className="bottom-space" />
    </div>
  );
}
