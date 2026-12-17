import { useState, type ReactNode } from 'react';
import type { Warning } from '../lib/calc';

const P: Record<string, ReactNode> = {
  today: <><rect x="3" y="5" width="18" height="16" rx="3" /><path d="M3 10h18M8 3v4M16 3v4" /></>,
  meal: <><path d="M3 12h18a9 9 0 0 1-18 0z" /><path d="M8 8c0-2 2-2 2-4M13 8c0-2 2-2 2-4" /></>,
  chart: <><path d="M3 20h18" /><path d="M5 16l5-5 4 3 6-7" /></>,
  drop: <path d="M12 3s7 7.5 7 12a7 7 0 0 1-14 0c0-4.5 7-12 7-12z" />,
  calc: <><rect x="5" y="3" width="14" height="18" rx="2" /><path d="M8 7h8M8 12h2M14 12h2M8 16h2M14 16h2" /></>,
  scale: <><rect x="3" y="4" width="18" height="16" rx="4" /><path d="M8 11a4 4 0 0 1 8 0M12 11l2-2" /></>,
  camera: <><path d="M4 8h3l2-3h6l2 3h3v11H4z" /><circle cx="12" cy="13" r="3.5" /></>,
  image: <><rect x="3" y="4" width="18" height="16" rx="2" /><circle cx="9" cy="10" r="2" /><path d="M3 18l6-5 4 3 3-2 5 4" /></>,
  star: <path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z" />,
  alert: <><path d="M12 3l10 18H2z" /><path d="M12 10v5M12 18v.5" /></>,
  settings: <><circle cx="12" cy="12" r="3" /><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M5 19l2-2M17 7l2-2" /></>,
  trash: <><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" /></>,
  check: <path d="M5 12l5 5 9-10" />,
  bolt: <path d="M13 2L4 14h7l-1 8 9-12h-7z" />,
  shield: <path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z" />,
  share: <><circle cx="18" cy="5" r="3" /><circle cx="6" cy="12" r="3" /><circle cx="18" cy="19" r="3" /><path d="M8.6 10.5l6.8-4M8.6 13.5l6.8 4" /></>,
  redo: <><path d="M4 12a8 8 0 1 0 3-6.2" /><path d="M4 4v5h5" /></>,
};
export function Icon({ name, size = 22 }: { name: string; size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{P[name]}</svg>;
}

export function Disclaimer({ compact }: { compact?: boolean }) {
  return (
    <div className="disclaimer" role="note" data-testid="disclaimer">
      <div className="disc-title"><Icon name="shield" size={16} /> 안전·건강 안내</div>
      본 앱은 의료 조언이 아니며 일반적인 체중 관리 정보를 제공합니다. 급격한 감량·탈수는 건강에 심각한 위험을 줄 수 있으니 어지럼증·두통·근육 경련 등 이상 증상이 있으면 즉시 중단하고 의료진과 상담하세요.
      <span className="disc-minor" data-testid="disclaimer-minor"> 만 18세 미만은 이 기능을 쓸 수 없어요. 성장기 급속 감량·탈수는 위험하니 보호자·지도자·의료진과 상의하세요.</span>
      {compact ? null : ' 기저질환이 있다면 반드시 전문가와 상의하세요.'}
    </div>
  );
}

export function WarningList({ items }: { items: Warning[] }) {
  if (!items.length) return null;
  return (
    <div className="warn-list" data-testid="safety-warning">
      {items.map((w, i) => (
        <div key={i} className={'warn ' + w.level}><Icon name="alert" size={18} /><span>{w.text}</span></div>
      ))}
    </div>
  );
}

export function Bar({ label, value, target, unit = '', display, sub, cap, testid }: { label: string; value: number; target: number; unit?: string; display?: (v: number) => string; sub?: string; cap?: boolean; testid?: string }) {
  const pct = target > 0 ? Math.min(100, (value / target) * 100) : 0;
  const over = cap ? value > target : value > target * 1.1;
  const f = display || ((v: number) => String(Math.round(v)));
  return (
    <div className="bar" data-testid={testid}>
      <div className="bar-head">
        <span className="bar-label">{label}{cap ? <em className="cap">상한</em> : null}</span>
        <span className="bar-val"><b>{f(value)}</b> / {f(target)}{unit}</span>
      </div>
      <div className="bar-track"><div className={'bar-fill' + (over ? ' over' : pct >= 100 ? ' done' : '')} style={{ width: pct + '%' }} /></div>
      {sub ? <div className="bar-sub">{sub}</div> : null}
    </div>
  );
}

export function PageHeader({ title, sub, right }: { title: string; sub?: string; right?: ReactNode }) {
  return (
    <header className="page-head">
      <div><h1>{title}</h1>{sub ? <p className="page-sub">{sub}</p> : null}</div>
      {right}
    </header>
  );
}

export function useToast(): [string, (m: string) => void] {
  const [msg, setMsg] = useState('');
  const show = (m: string) => { setMsg(m); window.setTimeout(() => setMsg((cur) => (cur === m ? '' : cur)), 2000); };
  return [msg, show];
}
export function Toast({ msg }: { msg: string }) { return msg ? <div className="toast" role="status" data-testid="toast">{msg}</div> : null; }

export function Stepper({ value, onChange, min = 0, max = 14, testid }: { value: number; onChange: (n: number) => void; min?: number; max?: number; testid?: string }) {
  return (
    <div className="stepper" data-testid={testid}>
      <button type="button" onClick={() => onChange(Math.max(min, value - 1))} aria-label="줄이기">−</button>
      <span>{value}</span>
      <button type="button" onClick={() => onChange(Math.min(max, value + 1))} aria-label="늘리기">+</button>
    </div>
  );
}
