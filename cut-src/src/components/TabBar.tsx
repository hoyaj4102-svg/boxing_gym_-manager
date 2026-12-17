import { NavLink } from 'react-router-dom';
import { Icon } from './ui';

const tabs = [
  { to: '/', label: '오늘', icon: 'today', id: 'today' },
  { to: '/log-meal', label: '식사', icon: 'meal', id: 'meal' },
  { to: '/progress', label: '추이', icon: 'chart', id: 'progress' },
  { to: '/refuel', label: '리커버리', icon: 'drop', id: 'refuel' },
  { to: '/calculator', label: '계산기', icon: 'calc', id: 'calculator' },
];
export default function TabBar() {
  return (
    <nav className="tabbar" aria-label="주요 메뉴">
      {tabs.map((t) => (
        <NavLink key={t.to} to={t.to} end={t.to === '/'} data-testid={'tab-' + t.id} className={({ isActive }) => 'tab' + (isActive ? ' active' : '')}>
          <Icon name={t.icon} size={22} />
          <span>{t.label}</span>
        </NavLink>
      ))}
    </nav>
  );
}
