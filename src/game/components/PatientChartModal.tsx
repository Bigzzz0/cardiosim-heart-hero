import React, { useRef, useState } from 'react';
import { LockKeyhole, Search, X } from 'lucide-react';
import type { ChartEntry, ChartSection, MissionDefinition, VitalSigns } from '../types';
import { AnimatedClinicProp } from './AnimatedClinicProp';
import { ChartHudArt } from './ChartHudArt';
import { FindingCard, FindingIcon, chartSections } from './FindingCard';
import { matchesRecord, nextControl } from './bedsideUx';
import './bedside-ux.css';

const sections = Object.keys(chartSections) as ChartSection[];
type ChartFilter = ChartSection | 'all';

export interface ChartViewBookmark {
  entries: readonly ChartEntry[];
  entryCount: number;
  filter: ChartFilter;
  query: string;
  scrollTop: number;
  indexTop: number;
  indexLeft: number;
}

interface PatientChartModalProps {
  caseId: string;
  missions: readonly MissionDefinition[];
  entries: readonly ChartEntry[];
  bookmark: React.MutableRefObject<ChartViewBookmark | null>;
  formatVitals: (vitals: VitalSigns) => string;
  onClose: () => void;
}

export function PatientChartModal({
  caseId,
  missions,
  entries,
  bookmark,
  formatVitals,
  onClose,
}: PatientChartModalProps) {
  // A new finding or a new round should still open on the latest unfiltered records.
  const [savedView] = useState(() => {
    const candidate = bookmark.current;
    return candidate?.entries === entries && candidate.entryCount === entries.length ? candidate : null;
  });
  const [filter, setFilter] = useState<ChartFilter>(savedView?.filter ?? 'all');
  const [query, setQuery] = useState(savedView?.query ?? '');
  const currentView = useRef({ filter, query });
  React.useLayoutEffect(() => { currentView.current = { filter, query }; }, [filter, query]);
  const search = useRef<HTMLInputElement>(null);
  const sheet = useRef<HTMLDivElement>(null);
  const index = useRef<HTMLElement>(null);
  const allSections = useRef<HTMLButtonElement>(null);
  const backdrop = useRef<HTMLDialogElement>(null);
  React.useLayoutEffect(() => {
    const dialog = backdrop.current;
    if (!dialog) return;
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const page = sheet.current;
    const tabs = index.current;
    // A native modal also makes the ward inert to assistive navigation, not just Tab.
    dialog.showModal();
    return () => {
      // Keep only an in-memory reading position; nothing is written to the checkpoint.
      bookmark.current = {
        entries, entryCount: entries.length, ...currentView.current,
        scrollTop: page?.scrollTop ?? 0,
        indexTop: tabs?.scrollTop ?? 0,
        indexLeft: tabs?.scrollLeft ?? 0,
      };
      dialog.close();
      // The interview is still visibility:hidden during this cleanup. Wait
      // until React has revealed it, without stealing focus from a new control.
      queueMicrotask(() => {
        if (opener?.isConnected && document.activeElement === document.body) {
          opener.focus({ preventScroll: true });
        }
      });
    };
  }, []);
  React.useLayoutEffect(() => {
    const viewport = window.visualViewport;
    const layer = backdrop.current;
    if (!viewport || !layer) return;
    function fit() {
      if (!layer || !viewport) return;
      // iOS can move and shrink the visual viewport without changing 100dvh.
      // Never follow a pinch zoom: the reader must be free to pan the paper.
      if (viewport.scale !== 1 || viewport.height >= window.innerHeight - 1) {
        layer.style.removeProperty('--dossier-viewport');
        layer.style.removeProperty('--dossier-offset');
        return;
      }
      layer.style.setProperty('--dossier-viewport', `${viewport.height}px`);
      layer.style.setProperty('--dossier-offset', `${viewport.offsetTop}px`);
    }
    fit();
    viewport.addEventListener('resize', fit);
    viewport.addEventListener('scroll', fit);
    return () => {
      viewport.removeEventListener('resize', fit);
      viewport.removeEventListener('scroll', fit);
    };
  }, []);
  React.useLayoutEffect(() => {
    if (!savedView) return;
    if (sheet.current) sheet.current.scrollTop = savedView.scrollTop;
    index.current?.scrollTo({ top: savedView.indexTop, left: savedView.indexLeft });
  }, [savedView]);
  const titles = new Map(missions.map(mission => [mission.id, mission.title.replace(/\n/g, ' ')]));
  const discovered = new Set(entries.map(entry => entry.section));
  const latest = entries[entries.length - 1];
  const section = entries.filter(entry => filter === 'all' || filter === entry.section);
  const matchesQuery = (entry: ChartEntry) =>
    matchesRecord(entry, chartSections[entry.section], query, formatVitals, titles.get(entry.mission));
  const records = section.filter(matchesQuery).reverse();
  const elsewhere = filter !== 'all' && !records.length && query.trim()
    ? entries.filter(matchesQuery).length : 0;
  const searchable = entries.length > 1;

  function changeQuery(value: string) {
    setQuery(value);
    if (sheet.current) sheet.current.scrollTop = 0;
  }

  function widenSearch() {
    setFilter('all');
    allSections.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    const page = sheet.current;
    if (page) {
      page.scrollTop = 0;
      // The button will disappear. Put the reader at the matching records, not back in the ward.
      page.focus({ preventScroll: true });
    }
  }

  const hasEdema = records.some(entry =>
    entry.section !== 'History' && /edema|บวม/i.test(`${entry.title} ${entry.text}`));

  function moveIndex(event: React.KeyboardEvent<HTMLElement>) {
    if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
    const buttons = [...event.currentTarget.querySelectorAll<HTMLButtonElement>('button:enabled')];
    const next = nextControl(event.key, buttons.indexOf(event.target as HTMLButtonElement), buttons.length, 'both');
    if (next === undefined) return;
    event.preventDefault();
    buttons[next].focus({ preventScroll: true });
    buttons[next].scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }

  // Keep reading keys available even if the only enabled control is Close.
  function scrollSheet(event: React.KeyboardEvent) {
    if (event.key === 'Escape') {
      event.stopPropagation();
      event.preventDefault();
      if (event.target === search.current && (query || event.nativeEvent.isComposing)) {
        if (!event.nativeEvent.isComposing) changeQuery('');
      } else {
        onClose();
      }
      return;
    }
    if (event.target === search.current) {
      if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
        event.preventDefault();
        sheet.current?.focus({ preventScroll: true });
        return;
      }
      return;
    }
    const page = sheet.current;
    if (!page || event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.key === '/' && search.current) {
      event.preventDefault();
      search.current.focus();
      return;
    }
    const distance = page.clientHeight * .85;
    const steps: Record<string, number> = {
      PageDown: distance, PageUp: -distance, Home: -page.scrollHeight, End: page.scrollHeight,
      ArrowUp: -60, ArrowDown: 60,
    };
    if (typeof steps[event.key] === 'number') {
      event.preventDefault();
      page.scrollTop += steps[event.key];
    }
  }

  function divider(key: ChartFilter) {
    const all = key === 'all';
    const count = all ? entries.length : entries.filter(entry => entry.section === key).length;
    const selected = key === filter;
    return (
      <button
        key={key}
        ref={all ? allSections : undefined}
        type="button"
        className={`dossier-tab${!count && !all ? ' unknown' : ''}`}
        aria-pressed={selected}
        aria-controls="dossier-records"
        disabled={!count || discovered.size < 2}
        onClick={event => {
          setFilter(key);
          event.currentTarget.scrollIntoView({ block: 'nearest', inline: 'nearest' });
          if (sheet.current) sheet.current.scrollTop = 0;
        }}
      >
        <span aria-hidden="true">{all ? <ChartHudArt kind="folder" /> : <FindingIcon section={key} />}</span>
        <b>{all ? 'ผลที่พบ' : chartSections[key]}</b>
        {count || all ? <i>{count}</i> : <LockKeyhole size={14} aria-label="ยังไม่พบข้อมูล" />}
      </button>
    );
  }

  return (
    <dialog
      ref={backdrop}
      className="modal-backdrop dossier-backdrop"
      aria-labelledby="chart-title"
      onKeyDown={scrollSheet}
      onCancel={event => { event.preventDefault(); onClose(); }}
      onPointerDown={event => {
        if (event.target === event.currentTarget) {
          event.preventDefault(); // Don't steal focus back after we restore the opener.
          onClose();
        }
      }}
    >
      <section className="chart-modal dossier">
        <div className="chart-header">
          <ChartHudArt kind="folder" />
          <div className="dossier-identity">
            <small>{caseId.replace(/^case-0?/, 'เคส ')}</small>
            <h2 id="chart-title">แฟ้มผู้ป่วย</h2>
          </div>
          <div className="dossier-count">
            <b>{discovered.size}/{sections.length}</b> หมวด
            <div aria-hidden="true">{sections.map(section => <i key={section} className={discovered.has(section) ? 'filled' : ''} />)}</div>
          </div>
          <button type="button" className="sheet-close" onClick={onClose} aria-label="ปิด Chart"><X size={22} strokeWidth={3} /></button>
        </div>

        <div className="dossier-body">
          <nav ref={index} className="dossier-index" onKeyDown={moveIndex} aria-label="หมวดข้อมูลผู้ป่วย">
            {divider('all')}
            {sections.map(divider)}
          </nav>
          <div className={`dossier-paper${searchable ? ' is-searchable' : ''}`}>
            {searchable && <div className="dossier-search">
              <Search size={18} aria-hidden="true" />
              <input type="search" enterKeyHint="search" ref={search} value={query} placeholder="ค้นหาบันทึก"
                aria-label="ค้นหาบันทึกในหมวดนี้" aria-keyshortcuts="/" title="ค้นหาข้อความ เวลา หรือขั้นตอนในหมวดนี้ [/]" aria-controls="dossier-records"
                autoComplete="off" spellCheck={false} onChange={event => changeQuery(event.target.value)} />
              <output aria-live="polite" aria-atomic="true" aria-label={`${filter === 'all' ? 'ผลที่พบ' : chartSections[filter]}: แสดง ${records.length} จาก ${section.length} บันทึก`}>
                {records.length}/{section.length}
              </output>
              {query && <button type="button" aria-label="ล้างคำค้น"
                onClick={() => { changeQuery(''); search.current?.focus(); }}>
                <X size={18} aria-hidden="true" />
              </button>}
            </div>}
            <div id="dossier-records" tabIndex={0} ref={sheet} className="dossier-scroll" role="region"
              aria-label={filter === 'all' ? 'ผลที่พบ' : chartSections[filter]}>
              <div className="dossier-page" key={filter}>
                {!!entries.length && !records.length && <div className="dossier-no-match">
                  <Search size={46} strokeWidth={2.6} aria-hidden="true" />
                  <p>{elsewhere ? 'ไม่พบบันทึกในหมวดนี้' : 'ไม่พบบันทึก ลองเปลี่ยนคำค้นหรือเลือกหมวดอื่น'}</p>
                  {elsewhere > 0 && <button type="button" onClick={widenSearch}>
                    ค้นทุกหมวด <span>· พบ {elsewhere} บันทึก</span>
                  </button>}
                </div>}
                {!entries.length && <div className="dossier-empty">
                  <AnimatedClinicProp kind="chart" className="chart-header-prop" />
                  <h3>ยังไม่มีบันทึก</h3>
                  <p>คุยกับผู้ป่วยหรือใช้อุปกรณ์ตรวจ ทุกอย่างที่พบจะมาเก็บไว้ที่นี่</p>
                  <button type="button" className="sheet-back" onClick={onClose}>กลับไปหาผู้ป่วย</button>
                </div>}
                {hasEdema && (
                  <div className="chart-edema-spotlight">
                    <AnimatedClinicProp kind="edema" className="chart-edema-prop" />
                    <div>
                      <strong>PITTING EDEMA ASSESSMENT</strong>
                      <p>พบอาการบวมกดบุ๋ม (Pitting Edema) บริเวณขาทั้ง 2 ข้าง แสดงถึงภาวะน้ำเกิน</p>
                    </div>
                  </div>
                )}
                {records.map(entry => (
                  <FindingCard key={entry.id} entry={entry} missionTitle={titles.get(entry.mission)} latest={entry.id === latest?.id} formatVitals={formatVitals} />
                ))}
                <div className="chart-source">
                  ค่าทั้งหมดเป็นข้อมูลจำลองเพื่อการศึกษา
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>
    </dialog>
  );
}
