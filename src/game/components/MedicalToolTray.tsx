import React from 'react';
import { BookOpen, GripHorizontal, MousePointer2, Package } from 'lucide-react';
import { ASSETS } from '../../constants/assets';
import type { MedicalTool } from '../types';
import { ToolCustomArt } from './ToolCustomArt';
import type { CaseEngine } from '../core/CaseEngine';
import { TrayHint } from './TrayHint';
import { nextControl } from './bedsideUx';
import './bedside-ux.css';

const compactLabels: Record<string, string> = {
  interview: 'ซักประวัติ',
  stethoscope: 'หูฟัง',
  bp: 'ความดัน',
  spo2: 'SpO₂',
  hand: 'ประเมิน',
  palpate: 'กดบุ๋ม',
};

// This non-interactive cue mirrors the tray, including its compact localized names.
export function NurseToolNote({ tool }: { tool: MedicalTool }) {
  return <div className="nurse2-prop-badge" data-nurse-tool={tool.id} aria-hidden="true">
    <ToolCustomArt toolId={tool.id} sprite={tool.sprite} />
    <span>{compactLabels[tool.id] ?? tool.name}</span>
  </div>;
}

type MedicalToolTrayProps = {
  onOpenChart: () => void;
  onOpenLab: () => void;
  engine: CaseEngine;
  findingsCount: number;
  tools: readonly MedicalTool[];
  selectedId: string | null;
  dragging: boolean;
  interactive: boolean;
  tutorial?: { toolId: string; toolName: string; targetName: string };
  onPointerDown: (tool: MedicalTool, event: React.PointerEvent<HTMLButtonElement>) => void;
  onClick: (tool: MedicalTool, event: React.MouseEvent<HTMLButtonElement>) => void;
};

export function MedicalToolTray({ tools, selectedId, dragging, interactive, tutorial, onPointerDown, onClick, onOpenChart, onOpenLab, engine, findingsCount }: MedicalToolTrayProps) {

  const keyboardHelp = React.useId();
  const activeTool = tools.find(tool => selectedId === tool.id);
  function navigateTools(event: React.KeyboardEvent<HTMLDivElement>) {
    if (dragging || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
    const tools = [...event.currentTarget.querySelectorAll<HTMLButtonElement>('button[data-tool-id]:enabled')];
    const current = tools.indexOf(event.target as HTMLButtonElement);
    if (current < 0) return;
    if (event.key === 'ArrowUp' && tools[current].dataset.toolId === selectedId) {
      // Follow the visible tab order, not the resolver's answer.
      const first = event.currentTarget.closest('main')?.querySelector<HTMLButtonElement>(
        '[data-patient-hotspot][tabindex="0"]',
      );
      if (first) {
        event.preventDefault();
        first.focus({ preventScroll: true });
      }
      return;
    }
    const next = nextControl(event.key, current, tools.length, 'x');
    if (next === undefined) return;
    event.preventDefault();
    tools[next].focus({ preventScroll: true });
  }

  return <div className={`toolbar supplied-toolbar tool-count-${tools.length} ${tutorial ? 'tutorial-active' : ''}`} style={{ ['--tool-count' as string]: Math.max(1, tools.length), ['--supplied-tray' as string]: `url("${ASSETS.handover.playToolbar}")` }} role="group" aria-label="ถาดอุปกรณ์สำหรับตรวจผู้ป่วย">
    <div className="toolbar-guide"><b>ถาดอุปกรณ์</b><span>ลากอุปกรณ์ไปที่ผู้ป่วย หรือเลือกอุปกรณ์แล้วแตะจุดตรวจ</span></div>
    {tutorial && <div className="tool-tutorial-tip" id="tool-drag-tutorial" role="status" aria-live="polite">
      <b>ภารกิจแรก · ลองลงมือ</b>
      <span className="mouse-tip">ลาก “{tutorial.toolName}” ไปที่ผู้ป่วย หรือคลิกแล้วเลือกจุดตรวจ</span>
      <span className="touch-tip">แตะ “{tutorial.toolName}” แล้วแตะ{tutorial.toolId === 'interview' ? 'แว่นขยายที่ศีรษะผู้ป่วย' : ` “${tutorial.targetName}”`}</span>
      <small>บนจอสัมผัส แตะเครื่องมือแล้วแตะจุดตรวจได้</small>
    </div>}
    <span className="bedside-sr" role="status" aria-atomic="true">
      {activeTool && !dragging && `เลือก ${activeTool.name} แล้ว เลือกจุดตรวจที่ผู้ป่วย`}
    </span>
    {tools.length > 0 && (
      <>
        <span className="equipment-dock-tag" aria-hidden="true"><Package size={12} /> อุปกรณ์ตรวจ</span>
        <span id={keyboardHelp} className="tray-keyboard-help">
          {tools.length > 1 && '← → เปลี่ยนอุปกรณ์ · '}Enter เลือก · ↑ ไปจุดตรวจ
        </span>
        <div className="tray-tools-group" role="group" aria-label="อุปกรณ์ตรวจ" onKeyDown={navigateTools}>
          {tools.map((tool, index) => {
            const active = selectedId === tool.id;
            const guided = tutorial?.toolId === tool.id;
            return <button key={tool.id} type="button" data-tool-id={tool.id}
              className={`${active ? 'selected' : ''} ${guided ? 'tutorial-tool' : ''}`}
              onPointerDown={event => onPointerDown(tool, event)} onClick={event => onClick(tool, event)}
              disabled={!interactive} aria-pressed={active} aria-keyshortcuts={String(index + 1)}
              aria-describedby={guided ? `tool-drag-tutorial ${keyboardHelp}` : keyboardHelp}
              aria-label={`ลาก ${tool.name} ไปยังผู้ป่วย หรือแตะเลือกแล้วแตะจุดตรวจ (คีย์ลัด ${index + 1})`}
              title={`ลาก ${tool.name} ไปยังผู้ป่วย หรือกด [${index + 1}]`}>
              <span className="tool-pad">
                <span className="tool-grip" aria-hidden="true"><GripHorizontal size={11} /></span>
                <ToolCustomArt toolId={tool.id} sprite={tool.sprite} />
              </span>
              <span className="tool-slot-label">
                <span className="tool-name-full">{tool.name}</span>
                <span className="tool-name-compact">{compactLabels[tool.id] ?? tool.name}</span>
              </span>
              {active && !dragging && <span className="tool-selected-flag" aria-hidden="true">
                <MousePointer2 size={13} fill="currentColor" />
              </span>}
              <kbd>{index + 1}</kbd>
              {dragging && active && <span className="tool-held-label">ถืออยู่</span>}
            </button>;
          })}
        </div>
        <span className="tray-divider" aria-hidden="true" />
      </>
    )}
    <div className="tray-utilities" role="group" aria-label="ข้อมูลและตัวช่วย (คลิกเปิดดู)">
      <span className="utilities-dock-tag" aria-hidden="true"><BookOpen size={11} /> ข้อมูล & ตัวช่วย</span>
      <button type="button" className="tray-utility lab-utility" onClick={onOpenLab} aria-label="เปิดผลแล็บ Lab" data-lab-control>
        <span className="tool-pad"><ToolCustomArt toolId="lab" /></span>
        <span className="tool-slot-label"><span className="tool-name-full">ผลแล็บ</span><span className="tool-name-compact">Lab</span></span>
      </button>
      <button type="button" className="tray-utility" onClick={onOpenChart} aria-label="เปิดแฟ้มผู้ป่วย" aria-keyshortcuts="F" title="เปิดแฟ้มผู้ป่วย [F]"><span className="tool-pad"><ToolCustomArt toolId="ehr" />{findingsCount > 0 && <i key={findingsCount} className="tray-count tray-count-pop">{findingsCount}</i>}</span><span className="tool-slot-label"><span className="tool-name-full">แฟ้มผู้ป่วย</span><span className="tool-name-compact">แฟ้ม</span></span><kbd>F</kbd></button>
      <TrayHint engine={engine} />
    </div>
  </div>;
}
