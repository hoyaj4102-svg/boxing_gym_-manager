import { Link } from 'react-router-dom';
import { STORAGE_KEY } from '../store';
import { Icon } from './ui';

export const DATA_ITEMS = ['나이', '감량 플랜(종목·체급·계체일·키·체중 목표)', '아침·취침 전 체중', '식사 기록과 즐겨찾기', '물 마신 양', '체크리스트'];

export function DataNotice({ compact }: { compact?: boolean }) {
  if (compact) {
    return (
      <div className="data-notice" role="note" data-testid="data-notice-compact">
        <div className="disc-title"><Icon name="settings" size={15} /> 내 데이터는 이 휴대폰에만</div>
        입력한 기록은 서버로 보내지 않고 이 휴대폰 브라우저에만 저장돼요. <Link className="link" to="/data" data-testid="data-notice-link">자세히·삭제</Link>
      </div>
    );
  }
  return (
    <section className="card data-notice-full" data-testid="data-notice">
      <h3><Icon name="settings" size={18} />내 데이터 안내</h3>
      <p><b>저장하는 것</b></p>
      <ul className="calc-notes">{DATA_ITEMS.map((x) => <li key={x}>{x}</li>)}</ul>
      <p><b>저장 위치</b> — 이 휴대폰 브라우저 안(저장소 이름 <code>{STORAGE_KEY}</code>)에만 있어요. re;member 서버, 관장님, 다른 회원에게 자동으로 보내지 않아요. 다른 기기나 다른 브라우저에서는 보이지 않고, 브라우저 데이터를 지우면 함께 지워져요.</p>
      <p><b>사진</b> — 식사 사진은 미리보기로만 쓰고 저장·전송하지 않아요.</p>
      <p><b>관장님께 공유</b> — 「관장님께 공유」를 눌러 직접 복사하거나 카카오톡 등 공유 창으로 보낼 때만 그 글이 전달돼요. 자동 전송은 없어요. 보낸 글은 카카오톡 등 그 앱의 정책을 따라요.</p>
      <p><b>삭제</b> — 아래 버튼을 누르면 이 기기에 저장된 시합 감량 케어 기록이 모두 지워져요. 되돌릴 수 없어요.</p>
    </section>
  );
}
