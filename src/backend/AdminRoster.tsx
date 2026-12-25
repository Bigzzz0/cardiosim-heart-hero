import { forwardRef, type KeyboardEvent, type Ref } from 'react';
import { ArrowDown, ArrowUp, ChevronRight } from 'lucide-react';
import { agoText, daysSince, firstDirection, nextSort, sortNames, sorts, stepIds, stepNames, type Direction, type Sort, type Status } from './adminView';
import { StatusChip, signed } from './AdminOverview';

export type Account = { id: string; email: string; accountType: 'kku' | 'gmail' };
/** Fields after `mistakeCount` are missing from reports saved before the roster knew them. */
export type Learner = Account & {
  roundCount: number; eventCount: number; mistakeCount: number; updatedAt?: string | null;
  step?: string | null; status?: Status; pre?: number | null; post?: number | null; case1?: number | null; case2?: number | null;
};
export const providerName = (type: Account['accountType']) => type === 'kku' ? 'KKU Mail' : 'Gmail';
const columns: { sort: Sort; label: string; className: string }[] = [
  { sort: 'email', label: 'ผู้เรียน', className: 'ca-col-who' }, { sort: 'step', label: 'ขั้นล่าสุด', className: 'ca-col-step' },
  { sort: 'post', label: 'ก่อน → หลัง', className: 'ca-col-tests' }, { sort: 'mistakes', label: 'พลาด', className: 'ca-col-mistakes' },
  { sort: 'activity', label: 'เล่นล่าสุด', className: 'ca-col-ago' },
];
/** A long address breaks before its @, not in the middle of a word. */
export function Email({ of }: { of: string }) {
  const at = of.indexOf('@');
  return <>{of.slice(0, Math.max(0, at))}<wbr />{of.slice(Math.max(0, at))}</>;
}
type Order = { sort: Sort; dir: Direction };
const ends: Record<Sort, [string, string]> = {
  email: ['ก่อนไปหลัง', 'หลังไปก่อน'], step: ['ขั้นแรกก่อน', 'ขั้นท้ายก่อน'], post: ['น้อยไปมาก', 'มากไปน้อย'],
  mistakes: ['น้อยไปมาก', 'มากไปน้อย'], activity: ['นานที่สุดก่อน', 'ล่าสุดก่อน'],
};
const bothWays = (sort: Sort): Direction[] => firstDirection[sort] === 'asc' ? ['asc', 'desc'] : ['desc', 'asc'];
const orderName = ({ sort, dir }: Order) => `${sortNames[sort]} ${ends[sort][dir === 'asc' ? 0 : 1]}`;

export function SortSelect({ order, change }: { order: Order; change: (order: Order) => void }) {
  return <select className="ca-sort" aria-label="เรียงรายชื่อ" value={order.sort + ' ' + order.dir} onChange={event => {
    const [sort, dir] = event.target.value.split(' ') as [Sort, Direction];
    change({ sort, dir });
  }}>{sorts.flatMap(sort => bothWays(sort).map(dir => <option key={sort + dir} value={sort + ' ' + dir}>เรียงตาม{orderName({ sort, dir })}</option>))}</select>;
}

function Row({ learner, selected, choose, rowRef }: { learner: Learner; selected: boolean; choose: () => void; rowRef?: Ref<HTMLButtonElement> }) {
  const { email, accountType, status, step, pre, post, case1, case2, updatedAt } = learner;
  const at = step ? stepIds.indexOf(step) + 1 : 0;
  return <button type="button" className="ca-row" data-testid="admin-player" ref={rowRef} aria-pressed={selected} onClick={choose}>
    <span className={`ca-avatar ca-avatar-${accountType}`} aria-hidden="true">{email.slice(0, 1).toUpperCase()}</span>
    <span className="ca-col-who"><strong><Email of={email} /></strong>
      <small><em className={`ca-badge ca-${accountType}`}>{providerName(accountType)}</em> {learner.roundCount} รอบ</small></span>
    {status && <span className="ca-col-step"><StatusChip status={status} days={daysSince(updatedAt)} />
      {step && <small>{stepNames.get(step) ?? step}{at > 0 && <span className="ca-steps-mini" aria-hidden="true">{stepIds.map((id, i) =>
        <i key={id} className={i < at ? `ca-fill-${status}` : ''} />)}</span>}</small>}</span>}
    <span className="ca-col-tests"><small className="ca-cell-name">ก่อน → หลัง</small>
      {pre ?? '–'} <span aria-hidden="true">→</span> <b>{post ?? '–'}</b>
      {pre != null && post != null && <em className={post < pre ? 'ca-down' : ''}>{signed(post - pre)}</em>}</span>
    <span className="ca-col-case ca-case-1"><small className="ca-cell-name">เคส 1</small>{case1 ?? '–'}</span>
    <span className="ca-col-case ca-case-2"><small className="ca-cell-name">เคส 2</small>{case2 ?? '–'}</span>
    <span className="ca-col-mistakes"><small className="ca-cell-name">พลาด</small>{learner.mistakeCount}</span>
    <span className="ca-col-ago">{agoText(updatedAt)}</span>
    <ChevronRight className="ca-row-open" aria-hidden="true" size={17} />
  </button>;
}

export const RosterTable = forwardRef<HTMLButtonElement, {
  learners: Learner[]; selected: string; order: Order; change: (order: Order) => void; choose: (id: string) => void; first: Ref<HTMLButtonElement>;
}>(function RosterTable({ learners, selected, order, change, choose, first }, selectedRow) {
  // Tab still visits every row. The arrows only make a long list quicker.
  function move(event: KeyboardEvent) {
    const step = event.key === 'ArrowDown' ? 'nextElementSibling' : event.key === 'ArrowUp' ? 'previousElementSibling' : null;
    const row = (event.target as HTMLElement).closest('.ca-row')?.parentElement;
    if (!step || !row) return;
    event.preventDefault();
    row[step]?.querySelector<HTMLElement>('.ca-row')?.focus();
  }
  return <>
    <div className="ca-row ca-head" role="group" aria-label="เรียงรายชื่อตาม">
      <span aria-hidden="true" />
      {columns.map(({ sort, label, className }) => {
        const on = order.sort === sort;
        const Arrow = order.dir === 'asc' ? ArrowUp : ArrowDown;
        return <button type="button" key={sort} className={className} aria-pressed={on}
          aria-label={`${label} ${on ? 'เรียงอยู่ ' + ends[sort][order.dir === 'asc' ? 0 : 1] : 'กดเพื่อเรียง'}`} onClick={() => change(nextSort(order, sort))}>
          {label}{on && <Arrow size={14} aria-hidden="true" />}</button>;
      })}
      <span className="ca-col-case ca-case-1" aria-hidden="true">เคส 1</span><span className="ca-col-case ca-case-2" aria-hidden="true">เคส 2</span>
      <span aria-hidden="true" />
    </div>
    <ul className="ca-list" onKeyDown={move}>{learners.map((learner, i) => <li key={learner.id}>
      <Row learner={learner} selected={learner.id === selected} choose={() => choose(learner.id)}
        rowRef={learner.id === selected ? selectedRow : i ? undefined : first} /></li>)}</ul>
  </>;
});
