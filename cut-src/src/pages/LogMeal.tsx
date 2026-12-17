import { useRef, useState, type ChangeEvent } from 'react';
import { useStore, totalsFor } from '../store';
import { analyzeText, itemFromFood, photoSuggestions, draftToItem, draftValues, sumNutri } from '../lib/foodDb';
import type { DraftItem, FoodItem, Nutri, Slot } from '../lib/types';
import { nowHM, todayYmd, uid } from '../lib/date';
import { Icon, PageHeader, Toast, useToast } from '../components/ui';

const SLOTS: Slot[] = ['아침', '점심', '저녁', '간식'];
const EXAMPLES = ['편의점 닭가슴살 1팩, 햇반 반 공기', '순대국밥 반 그릇', '삼각김밥 1개, 삶은 계란 2개', '소고기 150g, 현미밥 1공기, 김치'];
const FIELDS: { k: keyof Nutri; label: string; unit: string }[] = [
  { k: 'kcal', label: '열량', unit: 'kcal' }, { k: 'protein', label: '단백질', unit: 'g' }, { k: 'carbs', label: '탄수', unit: 'g' }, { k: 'fat', label: '지방', unit: 'g' }, { k: 'sodiumMg', label: '나트륨', unit: 'mg' },
];
function defaultSlot(): Slot { const h = new Date().getHours(); return h < 10 ? '아침' : h < 15 ? '점심' : h < 20 ? '저녁' : '간식'; }

export default function LogMeal() {
  const { state, addMeal, removeMeal, addFav, removeFav } = useStore();
  const today = todayYmd();
  const [slot, setSlot] = useState<Slot>(defaultSlot());
  const [text, setText] = useState('');
  const [photo, setPhoto] = useState<string | null>(null);
  const [items, setItems] = useState<DraftItem[]>([]);
  const [toast, showToast] = useToast();
  const camRef = useRef<HTMLInputElement>(null);
  const albumRef = useRef<HTMLInputElement>(null);

  const onFile = (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0]; if (!f) return;
    if (photo) URL.revokeObjectURL(photo);
    setPhoto(URL.createObjectURL(f));
    e.target.value = '';
  };
  const analyze = () => { const r = analyzeText(text); if (!r.length) { showToast('먹은 음식을 한 줄로 적어 주세요'); return; } setItems(r); };
  const setMult = (id: string, m: number) => setItems((p) => p.map((i) => (i.id === id ? { ...i, mult: m } : i)));
  const edit = (id: string, k: keyof Nutri, val: number) => setItems((p) => p.map((i) => (i.id === id ? { ...i, matched: true, base: { ...i.base, [k]: (isNaN(val) ? 0 : val) / i.mult } } : i)));
  const rename = (id: string, name: string) => setItems((p) => p.map((i) => (i.id === id ? { ...i, name } : i)));
  const total = sumNutri(items.map(draftValues));
  const title = items.map((i) => i.name).join(' + ');

  const reset = () => { setItems([]); setText(''); if (photo) URL.revokeObjectURL(photo); setPhoto(null); };
  const save = () => { if (!items.length) return; addMeal({ date: today, time: nowHM(), slot, title, items: items.map(draftToItem) }); reset(); showToast(slot + ' 식사를 오늘 기록에 저장했어요'); };
  const saveFav = () => { if (!items.length) return; addFav(title, items.map(draftToItem)); showToast('즐겨찾기에 추가했어요'); };
  const quickLog = (t: string, its: FoodItem[]) => { addMeal({ date: today, time: nowHM(), slot, title: t, items: its.map((i) => ({ ...i, id: uid() })) }); showToast('"' + t + '" 원탭 기록 완료'); };

  const recent: { title: string; items: FoodItem[]; date: string }[] = [];
  [...state.meals].filter((m) => m.date < today).sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time)).forEach((m) => { if (recent.length < 4 && !recent.some((r) => r.title === m.title)) recent.push({ title: m.title, items: m.items, date: m.date }); });
  const todays = state.meals.filter((m) => m.date === today).sort((a, b) => a.time.localeCompare(b.time));
  const tt = totalsFor(state, today);

  return (
    <div className="page">
      <PageHeader title="식사 기록" sub="한 줄 메모나 추천 목록에서 음식을 고르면 고정 음식표 기준으로 칼로리·탄단지·나트륨을 어림해요" />
      <div className="seg" role="tablist">
        {SLOTS.map((s) => <button key={s} data-testid={'slot-' + s} className={slot === s ? 'on' : ''} onClick={() => setSlot(s)}>{s}</button>)}
      </div>

      <section className="card">
        <input ref={camRef} type="file" accept="image/*" capture="environment" hidden onChange={onFile} data-testid="photo-camera" />
        <input ref={albumRef} type="file" accept="image/*" hidden onChange={onFile} data-testid="photo-album" />
        {photo ? (
          <div className="photo-box">
            <img src={photo} alt="식사 사진 미리보기" data-testid="photo-preview" />
            <div className="photo-side">
              <div className="mini-label">추천 음식 목록 — 맞는 음식을 탭 (사진을 인식하지 않아요)</div>
              <div className="chips">
                {photoSuggestions(slot).map((f) => <button key={f.id} className="chip" data-testid={'suggest-' + f.id} onClick={() => setItems((p) => [...p, itemFromFood(f, 1, '1' + f.unit)])}>+ {f.name}</button>)}
              </div>
              <button className="link" onClick={() => { URL.revokeObjectURL(photo); setPhoto(null); }}>사진 지우기</button>
            </div>
          </div>
        ) : (
          <div className="photo-actions">
            <button className="photo-btn" onClick={() => camRef.current?.click()}><Icon name="camera" size={26} /><span>카메라 촬영</span></button>
            <button className="photo-btn" onClick={() => albumRef.current?.click()}><Icon name="image" size={26} /><span>앨범에서 선택</span></button>
          </div>
        )}
        <p className="hint">AI가 아니에요. 사진은 이 기기 안에서 미리보기로만 쓰이고, 아래 추천은 끼니별 고정 목록이에요. 사진은 저장·전송되지 않아요.</p>
      </section>

      <section className="card">
        <label className="mini-label" htmlFor="meal-text">한 줄로 적기</label>
        <textarea id="meal-text" data-testid="meal-text" rows={2} placeholder="예: 편의점 닭가슴살 1팩, 햇반 반 공기" value={text} onChange={(e) => setText(e.target.value)} />
        <div className="chips scroll">
          {EXAMPLES.map((ex) => <button key={ex} className="chip ghost" onClick={() => setText(ex)}>{ex}</button>)}
        </div>
        <button className="btn primary full" data-testid="analyze-btn" onClick={analyze}><Icon name="bolt" size={18} />스마트 분석</button>
      </section>

      {items.length > 0 && (
        <section className="card" data-testid="analysis">
          <div className="card-title-row"><h3>분석 결과 · {items.length}개 항목</h3><button className="link" onClick={() => setItems([])}>모두 지우기</button></div>
          {items.map((it, idx) => {
            const v = draftValues(it);
            return (
              <div className={'item' + (it.matched ? '' : ' unmatched')} key={it.id} data-testid="meal-item">
                <div className="item-head">
                  <input className="item-name" value={it.name} onChange={(e) => rename(it.id, e.target.value)} aria-label="음식 이름" />
                  <span className="qty">{it.qtyLabel}</span>
                  <button className="icon-btn sm" aria-label="삭제" onClick={() => setItems((p) => p.filter((x) => x.id !== it.id))}><Icon name="trash" size={16} /></button>
                </div>
                {!it.matched && <div className="unmatched-note">데이터베이스에 없는 음식이에요. 아래 수치를 직접 입력해 주세요.</div>}
                <div className="mult">
                  {[0.5, 1, 1.5].map((m) => <button key={m} data-testid={'mult-' + idx + '-' + m} className={it.mult === m ? 'on' : ''} onClick={() => setMult(it.id, m)}>{m}배</button>)}
                </div>
                <div className="nutri-edit">
                  {FIELDS.map((f) => (
                    <label key={f.k}><span>{f.label}</span><input type="number" inputMode="decimal" data-testid={'edit-' + idx + '-' + f.k} value={v[f.k]} onChange={(e) => edit(it.id, f.k, parseFloat(e.target.value))} /><em>{f.unit}</em></label>
                  ))}
                </div>
              </div>
            );
          })}
          <div className="total-row" data-testid="analysis-total">
            <b>{Math.round(total.kcal)} kcal</b>
            <span>단 {total.protein.toFixed(1)}g · 탄 {total.carbs.toFixed(1)}g · 지 {total.fat.toFixed(1)}g · 나트륨 {Math.round(total.sodiumMg)}mg</span>
          </div>
          <div className="btn-row">
            <button className="btn ghost" data-testid="save-fav" onClick={saveFav}><Icon name="star" size={17} />즐겨찾기</button>
            <button className="btn primary grow" data-testid="save-meal" onClick={save}>오늘 {slot}로 저장</button>
          </div>
        </section>
      )}

      <section className="card">
        <h3>즐겨찾는 감량 식단</h3>
        {state.favorites.length === 0 ? <p className="empty">분석 결과에서 ☆ 즐겨찾기를 누르면 여기서 원탭 기록할 수 있어요.</p> : (
          <ul className="fav-list">
            {state.favorites.map((f) => (
              <li key={f.id} data-testid="fav-item">
                <div className="fav-info"><b>{f.title}</b><small>{Math.round(f.items.reduce((a, i) => a + i.kcal, 0))} kcal · 단백질 {Math.round(f.items.reduce((a, i) => a + i.protein, 0))}g</small></div>
                <button className="btn sm primary" onClick={() => quickLog(f.title, f.items)}>원탭 기록</button>
                <button className="icon-btn sm" aria-label="즐겨찾기 삭제" onClick={() => removeFav(f.id)}><Icon name="trash" size={15} /></button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {recent.length > 0 && (
        <section className="card">
          <h3>최근 먹은 식사</h3>
          <ul className="fav-list">
            {recent.map((r) => (
              <li key={r.title} data-testid="recent-item">
                <div className="fav-info"><b>{r.title}</b><small>{r.date.slice(5).replace('-', '/')} · {Math.round(r.items.reduce((a, i) => a + i.kcal, 0))} kcal</small></div>
                <button className="btn sm ghost" onClick={() => quickLog(r.title, r.items)}><Icon name="redo" size={15} />다시 기록</button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="card" data-testid="today-meals">
        <div className="card-title-row"><h3>오늘 기록</h3><span className="muted">{Math.round(tt.kcal)} kcal · 단백질 {Math.round(tt.protein)}g</span></div>
        {todays.length === 0 ? <p className="empty">오늘 기록이 아직 없어요.</p> : (
          <ul className="meal-list">
            {todays.map((m) => (
              <li key={m.id} data-testid="today-meal">
                <div><span className="slot-tag">{m.slot}</span><small className="muted">{m.time}</small></div>
                <div className="ml-title">{m.title}</div>
                <div className="ml-items">{m.items.map((i) => i.name + ' ' + i.qtyLabel).join(', ')}</div>
                <div className="ml-foot"><b>{Math.round(m.items.reduce((a, i) => a + i.kcal, 0))} kcal</b><button className="link danger" onClick={() => removeMeal(m.id)}>삭제</button></div>
              </li>
            ))}
          </ul>
        )}
      </section>
      <Toast msg={toast} />
    </div>
  );
}
