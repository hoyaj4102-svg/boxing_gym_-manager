import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useStore } from '../store';
import { DataNotice } from '../components/DataNotice';
import { Disclaimer, PageHeader } from '../components/ui';

export default function DataNoticePage() {
  const { deleteAllData } = useStore();
  const nav = useNavigate();
  const [confirm, setConfirm] = useState(false);
  return (
    <div className="page">
      <PageHeader title="내 데이터" sub="무엇을 어디에 저장하는지, 어떻게 지우는지" />
      <DataNotice />
      {confirm ? (
        <div className="card danger-zone" data-testid="delete-confirm">
          <p>정말 지울까요? 체중·식사·플랜 기록이 모두 사라지고 되돌릴 수 없어요.</p>
          <div className="row-actions">
            <button className="btn danger" data-testid="delete-all-confirm" onClick={() => { deleteAllData(); nav('/age', { replace: true }); }}>모두 지우기</button>
            <button className="btn ghost" onClick={() => setConfirm(false)}>취소</button>
          </div>
        </div>
      ) : (
        <button className="btn danger lg full" data-testid="delete-all" onClick={() => setConfirm(true)}>이 기기의 기록 모두 지우기</button>
      )}
      <button className="btn ghost full" data-testid="data-back" onClick={() => nav(-1)}>돌아가기</button>
      <Disclaimer compact />
    </div>
  );
}
