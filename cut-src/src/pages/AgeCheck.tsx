import { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { MIN_AGE, isAdult, useStore } from '../store';
import { Disclaimer, Icon } from '../components/ui';
import { DataNotice } from '../components/DataNotice';

// DEC-219 minor safeguard: block under 18 instead of a guardian checkbox.
// A guardian tick on the member's own phone cannot be verified, and this tool
// is built around fast weight cuts and water manipulation.
export default function AgeCheck() {
  const { state, setAge } = useStore();
  const nav = useNavigate();
  const [age, setAgeText] = useState('');
  if (isAdult(state.age)) return <Navigate to="/" replace />;

  if (state.age != null) {
    return (
      <div className="page age-block" data-testid="minor-block">
        <section className="block-card minor">
          <div className="block-title"><Icon name="shield" size={20} />만 {MIN_AGE}세 미만은 쓸 수 없어요</div>
          <p>시합 감량 케어는 성인 선수용이에요. 성장기에는 급속 감량, 수분 로딩, 탈수(사우나·땀복·물 끊기)가 키 성장·심장·신장에 해로울 수 있어요.</p>
          <ul>
            <li>체급은 지금 체중에 맞추고, 무리한 감량은 하지 마세요.</li>
            <li>감량이 꼭 필요하면 보호자, 관장님, 의료진과 먼저 상의하세요.</li>
            <li>어지럼증·두통·경련이 있으면 바로 쉬고 어른에게 알리세요.</li>
          </ul>
        </section>
        <p className="hint">나이를 잘못 입력했다면 <Link className="link" to="/data" data-testid="minor-data-link">내 데이터 안내</Link>에서 이 기기 기록을 지운 뒤 다시 시작할 수 있어요.</p>
        <Disclaimer />
      </div>
    );
  }

  const n = age.trim() === '' ? NaN : Number(age);
  const ok = Number.isInteger(n) && n >= 1 && n <= 100;
  const submit = () => { if (!ok) return; setAge(n); nav(n >= MIN_AGE ? '/welcome' : '/age', { replace: true }); };
  return (
    <div className="page age-check" data-testid="age-check">
      <header className="ob-head">
        <div className="brand">시합 감량 케어</div>
        <h1>먼저 나이를 알려주세요</h1>
        <p className="page-sub">만 {MIN_AGE}세 이상 선수만 쓸 수 있어요. 나이는 이 기기에만 저장돼요.</p>
      </header>
      <section className="card">
        <label className="field"><span>만 나이 (필수)</span>
          <div className="input-unit"><input data-testid="age-check-input" type="number" inputMode="numeric" required min={1} max={100} placeholder="예: 24" value={age} onChange={(e) => setAgeText(e.target.value)} /><em>세</em></div>
        </label>
        <button className="btn primary lg full" data-testid="age-check-submit" disabled={!ok} onClick={submit}>확인</button>
      </section>
      <DataNotice compact />
      <Disclaimer compact />
    </div>
  );
}
