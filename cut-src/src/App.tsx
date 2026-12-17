import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import type { ReactNode } from 'react';
import { useStore } from './store';
import TabBar from './components/TabBar';
import Welcome from './pages/Welcome';
import Onboarding from './pages/Onboarding';
import Today from './pages/Today';
import LogMeal from './pages/LogMeal';
import Progress from './pages/Progress';
import Calculator from './pages/Calculator';
import Refuel from './pages/Refuel';
import AgeCheck from './pages/AgeCheck';
import DataNoticePage from './pages/DataNotice';
import { isAdult } from './store';
import { isPreviewDemo } from './gate';

// Every screen except the age check and the data notice needs a confirmed age of 18+ (DEC-219).
function RequireAdult({ children }: { children: ReactNode }) {
  const { state } = useStore();
  return isAdult(state.age) ? <>{children}</> : <Navigate to="/age" replace />;
}
function RequirePlan({ children }: { children: ReactNode }) {
  const { state } = useStore();
  if (!isAdult(state.age)) return <Navigate to="/age" replace />;
  return state.plan ? <>{children}</> : <Navigate to="/welcome" replace />;
}

export default function App() {
  const loc = useLocation();
  const { state } = useStore();
  const hideTabs = loc.pathname === '/onboarding' || loc.pathname === '/welcome' || loc.pathname === '/age' || loc.pathname === '/data' || !isAdult(state.age);
  return (
    <div className="shell">
      <div className="frame fight-cut">
        {isPreviewDemo() && <div className="demo-banner" data-testid="demo-banner">미리보기 · 스위치 꺼짐 · 이 기기에만 저장</div>}
        <main className="content" key={loc.pathname}>
          <Routes>
            <Route path="/" element={<RequirePlan><Today /></RequirePlan>} />
            <Route path="/age" element={<AgeCheck />} />
            <Route path="/data" element={<DataNoticePage />} />
            <Route path="/welcome" element={<RequireAdult><Welcome /></RequireAdult>} />
            <Route path="/onboarding" element={<RequireAdult><Onboarding /></RequireAdult>} />
            <Route path="/log-meal" element={<RequirePlan><LogMeal /></RequirePlan>} />
            <Route path="/progress" element={<RequirePlan><Progress /></RequirePlan>} />
            <Route path="/calculator" element={<RequireAdult><Calculator /></RequireAdult>} />
            <Route path="/refuel" element={<RequireAdult><Refuel /></RequireAdult>} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </main>
        {!hideTabs && <TabBar />}
      </div>
    </div>
  );
}
