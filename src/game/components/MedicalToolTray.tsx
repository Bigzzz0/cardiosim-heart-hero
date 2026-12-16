import React from 'react';
import { BookOpen, GripHorizontal, Package } from 'lucide-react';
import { ASSETS } from '../../constants/assets';
import type { MedicalTool } from '../types';
import { ToolCustomArt } from './ToolCustomArt';

const compactLabels: Record<string, string> = {
  interview: 'ซักประวัติ',
  stethoscope: 'หัวฟัง',
  bp: 'ความดัน',
  spo2: 'SpO₂',
  hand: 'ประเมิน',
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
  onHint: () => void;
  findingsCount: number;
  tools: readonly MedicalTool[];
  selectedId: string | null;
  dragging: boolean;
  interactive: boolean;
  tutorial?: { toolId: string; toolName: string; targetName: string };
  onPointerDown: (tool: MedicalTool, event: React.PointerEvent<HTMLButtonElement>) => void;
  onClick: (tool: MedicalTool, event: React.MouseEvent<HTMLButtonElement>) => void;
};

export function MedicalToolTray({ tools, selectedId, dragging, interactive, tutorial, onPointerDown, onClick, onOpenChart, onHint, findingsCount }: MedicalToolTrayProps) {

  return <div className={`toolbar supplied-toolbar tool-count-${tools.length} ${tutorial ? 'tutorial-active' : ''}`} style={{ ['--tool-count' as string]: Math.max(1, tools.length), ['--supplied-tray' as string]: `url("${ASSETS.handover.playToolbar}")` }} role="group" aria-label="ถาดอุปกรณ์สำหรับตรวจผู้ป่วย">
    <div className="toolbar-guide"><b>ถาดอุปกรณ์</b><span>กดค้างเพื่อหยิบ · ลากไปยังผู้ป่วย</span></div>
    {tutorial && <div className="tool-tutorial-tip" id="tool-drag-tutorial" role="status" aria-live="polite">
      <b>ภารกิจแรก · ลองลงมือ</b>
      <span className="mouse-tip">กดค้าง “{tutorial.toolName}” แล้วลากไปหาผู้ป่วย</span>
      <span className="touch-tip">แตะ “{tutorial.toolName}” เพื่อเริ่มพูดคุย</span>
      <small>บนจอสัมผัส แตะเครื่องมือแล้วแตะจุดตรวจได้</small>
    </div>}
    {tools.length > 0 && (
      <>
        <span className="equipment-dock-tag" aria-hidden="true"><Package size={12} /> อุปกรณ์ตรวจ</span>
        <div className="tray-tools-group" role="group" aria-label="อุปกรณ์ตรวจ (ลากใช้งาน)">
          {tools.map((tool, index) => { const active = selectedId === tool.id; const guided = tutorial?.toolId === tool.id; return <button key={tool.id} data-tool-id={tool.id} className={`${active ? 'selected' : ''} ${guided ? 'tutorial-tool' : ''}`} onPointerDown={event => onPointerDown(tool, event)} onClick={event => onClick(tool, event)} disabled={!interactive} aria-pressed={active} aria-describedby={guided && tutorial ? 'tool-drag-tutorial' : undefined} aria-label={`ลาก ${tool.name} ไปยังผู้ป่วย หรือแตะเลือกแล้วแตะจุดตรวจ (คีย์ลัด ${index + 1})`} title={`ลาก ${tool.name} ไปยังผู้ป่วย หรือกด [${index + 1}]`}><span className="tool-pad"><span className="tool-grip" aria-hidden="true"><GripHorizontal size={11} /></span><ToolCustomArt toolId={tool.id} sprite={tool.sprite} /></span><span className="tool-slot-label"><span className="tool-name-full">{tool.name}</span><span className="tool-name-compact">{compactLabels[tool.id] ?? tool.name}</span></span><kbd>{index + 1}</kbd>{dragging && active && <span className="tool-held-label">ถืออยู่</span>}</button>; })}
        </div>
        <span className="tray-divider" aria-hidden="true" />
      </>
    )}
    <div className="tray-utilities" role="group" aria-label="ข้อมูลและตัวช่วย (คลิกเปิดดู)">
      <span className="utilities-dock-tag" aria-hidden="true"><BookOpen size={11} /> ข้อมูล & ตัวช่วย</span>
      <button type="button" className="tray-utility" onClick={onOpenChart} aria-label="เปิดแฟ้มผู้ป่วย" aria-keyshortcuts="F" title="เปิดแฟ้มผู้ป่วย [F]"><span className="tool-pad"><ToolCustomArt toolId="ehr" />{findingsCount > 0 && <i key={findingsCount} className="tray-count tray-count-pop">{findingsCount}</i>}</span><span className="tool-slot-label"><span className="tool-name-full">แฟ้มผู้ป่วย</span><span className="tool-name-compact">แฟ้ม</span></span><kbd>F</kbd></button>
      <button type="button" className="tray-utility" onClick={onHint} aria-label="ขอคำแนะนำ" aria-keyshortcuts="H" title="ขอคำแนะนำ [H]"><span className="tool-pad"><ToolCustomArt toolId="hint" /></span><span className="tool-slot-label"><span className="tool-name-full">คำแนะนำ</span><span className="tool-name-compact">คำใบ้</span></span><kbd>H</kbd></button>
    </div>
  </div>;
}
