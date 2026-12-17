import { Link, useNavigate } from 'react-router-dom';
import { useStore } from '../store';
import { Disclaimer, Icon } from '../components/ui';
import { DataNotice } from '../components/DataNotice';

export default function Welcome() {
  const { loadSample } = useStore();
  const nav = useNavigate();
  return (
    <div className="page welcome">
      <div className="hero">
        <img src={import.meta.env.BASE_URL + 'icon.svg'} width={76} height={76} alt="" className="hero-icon" />
        <h1 className="hero-title">시합 감량 케어</h1>
        <p className="tagline">시합 날짜에서 거꾸로 짜는 감량 코치</p>
        <p className="hero-sub">re;member 회원용 시험판이에요.<br />복싱·주짓수·MMA·유도·무에타이·바디프로필까지<br />체급 맞추기부터 계체 후 리커버리까지 한 주 단위로.</p>
      </div>
      <ul className="feature-list">
        <li><Icon name="today" size={18} />D-day 역산 체중·수분·식단 목표</li>
        <li><Icon name="meal" size={18} />한식·편의점 식단 한 줄 입력 → 음식표 기준 어림 (AI 아님)</li>
        <li><Icon name="shield" size={18} />당일 계체 탈수 감량 차단 안전장치</li>
        <li><Icon name="drop" size={18} />계체 후 시간대별 리커버리 타임라인</li>
      </ul>
      <div className="welcome-actions">
        <button className="btn primary lg" data-testid="start-onboarding" onClick={() => nav('/onboarding')}>내 플랜 만들기</button>
        <button className="btn ghost lg" data-testid="sample-btn" onClick={() => { loadSample(); nav('/'); }}>샘플 선수(복싱 D-6)로 바로 체험</button>
        <Link className="link-btn" to="/calculator" data-testid="welcome-calculator">감량 계산기 →</Link>
      </div>
      <DataNotice compact />
      <Disclaimer compact />
    </div>
  );
}
