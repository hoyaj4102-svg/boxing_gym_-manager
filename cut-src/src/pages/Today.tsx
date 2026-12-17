import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useStore, totalsFor } from '../store';
import { dailyTargets, plannedWeight, paceOf, dayLabel, weighDateOf, sportOf, coachLine, PHASES } from '../lib/calc';
import { todayYmd, weekOf, addDays, diffDays, dayNum, dowLabel, md } from '../lib/date';
import { buildCoachReport } from '../lib/shareReport';
import { Bar, Icon, Toast, useToast } from '../components/ui';

const fmtL = (ml: number) => (ml / 1000).toFixed(2) + ' L';

function WeightRow({ label, value, onSave, testid }: { label: string; value?: number; onSave: (kg: number) => void; testid: string }) {
  const [edit, setEdit] = useState(value == null);
  const [v, setV] = useState(value != null ? String(value) : '');
  const save = () => { const n = parseFloat(v); if (n > 30 && n < 250) onSave(Math.round(n * 10) / 10); };
  return (
    <div className="wrow">
      <span className="wrow-label">{label}</span>
      {edit ? (
        <div className="wrow-input">
          <input type="number" inputMode="decimal" step="0.1" placeholder="kg" value={v} data-testid={'w-' + testid + '-input'} onChange={(e) => setV(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') save(); }} />
          <button className="btn sm primary" data-testid={'w-' + testid + '-save'} onClick={save}>저장</button>
        </div>
      ) : (
        <button className="wrow-val" data-testid={'w-' + testid + '-val'} onClick={() => setEdit(true)}>{value}kg <small>수정</small></button>
      )}
    </div>
  );
}

function WeightModal({ onClose, onSave, defaultKg }: { onClose: () => void; onSave: (slot: 'am' | 'pm', kg: number) => void; defaultKg?: number }) {
  const [slot, setSlot] = useState<'am' | 'pm'>(new Date().getHours() < 15 ? 'am' : 'pm');
  const [v, setV] = useState(defaultKg ? String(defaultKg) : '');
  const save = () => { const n = parseFloat(v); if (n > 30 && n < 250) { onSave(slot, Math.round(n * 10) / 10); onClose(); } };
  return (
    <div className="modal-back" onClick={onClose}>
      <div className="modal" role="dialog" aria-label="체중 빠른 입력" onClick={(e) => e.stopPropagation()}>
        <h3>체중 빠른 입력</h3>
        <div className="seg">
          <button data-testid="modal-am" className={slot === 'am' ? 'on' : ''} onClick={() => setSlot('am')}>아침 공복</button>
          <button data-testid="modal-pm" className={slot === 'pm' ? 'on' : ''} onClick={() => setSlot('pm')}>취침 전</button>
        </div>
        <div className="big-input"><input type="number" inputMode="decimal" step="0.1" value={v} autoFocus data-testid="modal-kg" onChange={(e) => setV(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') save(); }} /><span>kg</span></div>
        <div className="modal-actions">
          <button className="btn ghost" onClick={onClose}>취소</button>
          <button className="btn primary" data-testid="modal-save" onClick={save}>저장</button>
        </div>
      </div>
    </div>
  );
}

function ShareModal({ text, onClose, onToast }: { text: string; onClose: () => void; onToast: (m: string) => void }) {
  const [copied, setCopied] = useState(false);
  const [canShare, setCanShare] = useState(false);
  useEffect(() => { setCanShare(typeof navigator !== 'undefined' && typeof navigator.share === 'function'); }, []);
  const copy = async () => {
    let ok = false;
    try { await navigator.clipboard.writeText(text); ok = true; } catch { /* fallback below */ }
    if (!ok) {
      try {
        const ta = document.createElement('textarea');
        ta.value = text; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
        document.body.appendChild(ta); ta.select(); ok = document.execCommand('copy'); document.body.removeChild(ta);
      } catch { ok = false; }
    }
    if (ok) { setCopied(true); onToast('복사했어요. 카톡에 붙여넣어 관장님께 보내세요'); window.setTimeout(() => setCopied(false), 2500); }
    else onToast('복사하지 못했어요. 아래 텍스트를 길게 눌러 복사해 주세요');
  };
  const share = async () => {
    try { await navigator.share({ title: '오늘 감량 현황', text }); }
    catch (e) { if ((e as Error)?.name !== 'AbortError') { await copy(); } }
  };
  return (
    <div className="modal-back" onClick={onClose}>
      <div className="modal share-modal" role="dialog" aria-label="관장님께 공유" data-testid="share-modal" onClick={(e) => e.stopPropagation()}>
        <div className="card-title-row"><h3>관장님께 공유</h3><button className="icon-btn sm" aria-label="닫기" data-testid="share-close" onClick={onClose}>✕</button></div>
        <p className="hint" style={{ marginTop: 0 }}>오늘 감량 현황을 복사해 카톡 등으로 관장님께 보내세요. 어디로도 자동 전송되지 않아요.</p>
        <pre className="share-preview" data-testid="share-text">{text}</pre>
        <div className="modal-actions">
          <button className={'btn ' + (copied ? 'done' : 'primary')} data-testid="share-copy" onClick={copy}>{copied ? <><Icon name="check" size={17} />복사됨</> : '리포트 복사'}</button>
          {canShare && <button className="btn ghost" data-testid="share-native" onClick={share}>공유하기</button>}
        </div>
      </div>
    </div>
  );
}

export default function Today() {
  const { state, addWater, logWeight } = useStore();
  const plan = state.plan!;
  const nav = useNavigate();
  const today = todayYmd();
  const [sel, setSel] = useState(today);
  const [wk, setWk] = useState(0);
  const [modal, setModal] = useState(false);
  const [share, setShare] = useState(false);
  const [toast, showToast] = useToast();
  const week = weekOf(addDays(today, wk * 7));
  const weighDate = weighDateOf(plan);
  const dLeft = diffDays(today, weighDate);
  const t = dailyTargets(plan, sel);
  const tot = totalsFor(state, sel);
  const water = state.water[sel] || 0;
  const planned = plannedWeight(plan, sel);
  const w = state.weights[sel] || {};
  const actual = w.am ?? w.pm;
  const pace = actual != null ? paceOf(actual, planned) : null;
  const s = sportOf(plan.sport);
  const isToday = sel === today;
  const meals = state.meals.filter((m) => m.date === sel).sort((a, b) => a.time.localeCompare(b.time));
  const addW = (ml: number) => { addWater(sel, ml); showToast('물 +' + ml + ' mL 기록했어요'); };

  return (
    <div className="page today">
      <header className="today-head">
        <div className="brand-row">
          <span className="brand">시합 감량 케어</span>
          <div className="head-actions">
            <button className="btn sm ghost share-btn" data-testid="share-open" onClick={() => setShare(true)}><Icon name="share" size={15} />관장님께 공유</button>
            <Link to="/data" className="icon-btn data-link" aria-label="내 데이터 안내·삭제" data-testid="data-link"><Icon name="trash" size={18} /></Link>
            <Link to="/onboarding" className="icon-btn" aria-label="플랜 수정" data-testid="edit-plan"><Icon name="settings" size={20} /></Link>
          </div>
        </div>
        <div className="dday" data-testid="dday">{dayLabel(dLeft)}</div>
        <div className="meta-row">
          <span className="chip sm">{s.name}</span>
          <span className="chip sm">{plan.weightClass || '목표 ' + plan.targetKg + 'kg'}</span>
          <span className={'chip sm ' + (plan.weighType === 'sameDay' ? 'chip-blue' : 'chip-red')}>{plan.weighType === 'sameDay' ? '당일 계체' : '전일 계체'}</span>
          <span className="chip sm">계체 {md(weighDate)} {plan.weighInAt.slice(11, 16)}</span>
        </div>
      </header>

      <div className="weekbar" role="tablist" aria-label="주간 날짜">
        <button className="wk-nav" aria-label="이전 주" onClick={() => setWk(wk - 1)}>‹</button>
        {week.map((d) => {
          const dl = diffDays(d, weighDate);
          const has = !!state.weights[d] || state.meals.some((m) => m.date === d) || !!state.water[d];
          return (
            <button key={d} role="tab" aria-selected={d === sel} data-testid={'day-' + d} className={['wk-day', d === sel ? 'sel' : '', d === today ? 'today' : '', dl === 0 ? 'weigh' : ''].join(' ')} onClick={() => setSel(d)}>
              <span className="wk-dow">{dowLabel(d)}</span>
              <span className="wk-num">{dayNum(d)}</span>
              <span className="wk-tag">{dl === 0 ? '계체' : dl > 0 && dl <= 6 ? 'D-' + dl : has ? '•' : ''}</span>
            </button>
          );
        })}
        <button className="wk-nav" aria-label="다음 주" onClick={() => setWk(wk + 1)}>›</button>
      </div>
      {!isToday && (
        <div className="sel-note" data-testid="sel-note">{md(sel)}({dowLabel(sel)}) 목표·기록 보는 중 · D{diffDays(sel, weighDate) >= 0 ? '-' + diffDays(sel, weighDate) : '+' + -diffDays(sel, weighDate)} <button className="link" onClick={() => { setSel(today); setWk(0); }}>오늘로</button></div>
      )}

      <section className="card weight-card" data-testid="weight-card">
        <div className="card-title-row">
          <h3>목표 체중 체크</h3>
          {pace && <span className={'pace pace-' + pace} data-testid="pace-badge">{pace}</span>}
        </div>
        <div className="weight-plan">오늘 계획 <b>{planned.toFixed(1)}kg</b> · 최종 목표 {plan.targetKg}kg{actual != null ? <> · 차이 <b className={actual - planned > 0.3 ? 'txt-red' : 'txt-lime'}>{(actual - planned >= 0 ? '+' : '') + (actual - planned).toFixed(1)}kg</b></> : null}</div>
        <WeightRow key={sel + 'am' + (w.am ?? '')} label="아침 (기상 직후)" value={w.am} testid="am" onSave={(kg) => { logWeight(sel, 'am', kg); showToast('아침 체중 ' + kg + 'kg 기록'); }} />
        <WeightRow key={sel + 'pm' + (w.pm ?? '')} label="취침 전" value={w.pm} testid="pm" onSave={(kg) => { logWeight(sel, 'pm', kg); showToast('취침 전 체중 ' + kg + 'kg 기록'); }} />
        <p className="coach" data-testid="coach-line"><Icon name="bolt" size={16} />{coachLine(pace, t.phase, plan.weighType, actual != null ? actual - planned : null)}</p>
      </section>

      <section className="card" data-testid="targets-card">
        <div className="card-title-row">
          <h3>{isToday ? '오늘의' : md(sel)} 5대 목표</h3>
          <span className="phase-tag">{PHASES[t.phase].name}</span>
        </div>
        <Bar label="칼로리" value={tot.kcal} target={t.kcal} unit=" kcal" testid="bar-kcal" />
        <Bar label="수분" value={water} target={t.waterMl} display={fmtL} sub={water.toLocaleString() + ' / ' + Math.round(t.waterMl).toLocaleString() + ' mL'} testid="bar-water" />
        <Bar label="단백질" value={tot.protein} target={t.protein} unit=" g" testid="bar-protein" />
        <Bar label="탄수화물" value={tot.carbs} target={t.carbs} unit=" g" testid="bar-carbs" />
        <Bar label="나트륨" value={tot.sodiumMg / 1000} target={t.sodiumG} unit=" g" cap display={(v) => v.toFixed(1)} testid="bar-sodium" />
      </section>

      <section className="card">
        <div className="card-title-row"><h3>{isToday ? '오늘' : md(sel)} 식사</h3><Link to="/log-meal" className="link">+ 기록하기</Link></div>
        {meals.length === 0 ? <p className="empty">아직 기록이 없어요. 한 줄만 적어도 자동으로 계산해 드려요.</p> : (
          <ul className="meal-mini">
            {meals.map((m) => (
              <li key={m.id}><span className="slot-tag">{m.slot}</span><span className="mm-title">{m.title}</span><b>{Math.round(m.items.reduce((a, i) => a + i.kcal, 0))} kcal</b></li>
            ))}
          </ul>
        )}
      </section>
      <div className="quick-space" />

      <div className="quickbar" data-testid="quickbar">
        <button className="qa qa-main" data-testid="qa-meal" onClick={() => nav('/log-meal')}><Icon name="meal" size={20} />식사 기록</button>
        <button className="qa" data-testid="water-250" onClick={() => addW(250)}><Icon name="drop" size={17} />+250 mL</button>
        <button className="qa" data-testid="water-500" onClick={() => addW(500)}><Icon name="drop" size={17} />+500 mL</button>
        <button className="qa" data-testid="weight-quick" onClick={() => setModal(true)}><Icon name="scale" size={17} />체중</button>
      </div>
      {share && <ShareModal onClose={() => setShare(false)} onToast={showToast} text={(() => {
        const tw = state.weights[today] || {}; const tp = plannedWeight(plan, today); const ta = tw.am ?? tw.pm; const tt2 = totalsFor(state, today); const tg = dailyTargets(plan, today);
        return buildCoachReport({ plan, today, dLeft, am: tw.am, pm: tw.pm, planned: tp, pace: ta != null ? paceOf(ta, tp) : null, kcal: tt2.kcal, kcalTarget: tg.kcal, protein: tt2.protein, proteinTarget: tg.protein, waterMl: state.water[today] || 0, waterTargetMl: tg.waterMl });
      })()} />}
      {modal && <WeightModal defaultKg={actual ?? plan.currentKg} onClose={() => setModal(false)} onSave={(slot, kg) => { logWeight(sel, slot, kg); showToast((slot === 'am' ? '아침' : '취침 전') + ' 체중 ' + kg + 'kg 기록'); }} />}
      <Toast msg={toast} />
    </div>
  );
}
