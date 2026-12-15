import React from 'react';
import { BookOpen, GripHorizontal, Package } from 'lucide-react';
import { ASSETS } from '../../constants/assets';
import type { MedicalTool } from '../types';

const compactLabels: Record<string, string> = {
  interview: 'ซักประวัติ',
  stethoscope: 'หัวฟัง',
  bp: 'ความดัน',
  spo2: 'SpO₂',
  hand: 'ประเมิน',
};

export function ToolCustomArt({ toolId }: { toolId: string }) {
  if (toolId === 'interview') {
    return (
      <svg className="tool-art tool-custom-svg" viewBox="0 0 64 56" fill="none" aria-hidden="true">
        <rect x="6" y="10" width="44" height="32" rx="12" fill="#e9f7ff" stroke="#3f6277" strokeWidth="2.6" />
        <path d="M18 42 L13 51 L27 42" fill="#e9f7ff" stroke="#3f6277" strokeWidth="2.6" strokeLinejoin="round" />
        <line x1="15" y1="21" x2="39" y2="21" stroke="#5393b8" strokeWidth="2.8" strokeLinecap="round" />
        <line x1="15" y1="29" x2="33" y2="29" stroke="#7fb7d6" strokeWidth="2.8" strokeLinecap="round" />
        <circle cx="48" cy="15" r="9" fill="#ffd9e6" stroke="#3f6277" strokeWidth="2.4" />
        <path d="M48 11 V19 M44 15 H52" stroke="#c94f78" strokeWidth="2.4" strokeLinecap="round" />
      </svg>
    );
  }
  if (toolId === 'bp') {
    return (
      <svg className="tool-art tool-custom-svg" viewBox="0 0 64 56" fill="none" aria-hidden="true">
        <rect x="7" y="13" width="28" height="32" rx="6" fill="#d9eef9" stroke="#3f6277" strokeWidth="2.6" />
        <line x1="11" y1="22" x2="31" y2="22" stroke="#85b9d4" strokeWidth="2.4" strokeLinecap="round" />
        <line x1="11" y1="29" x2="25" y2="29" stroke="#85b9d4" strokeWidth="2.4" strokeLinecap="round" />
        <path d="M35 37 H43 Q47 37 47 33 V29" stroke="#3f6277" strokeWidth="2.6" strokeLinecap="round" />
        <circle cx="47" cy="19" r="11.5" fill="#fffdf6" stroke="#3f6277" strokeWidth="2.6" />
        <circle cx="47" cy="19" r="7.5" fill="#eef8fd" />
        <path d="M47 19 L52 14" stroke="#d95c6e" strokeWidth="2.4" strokeLinecap="round" />
        <circle cx="47" cy="19" r="2" fill="#3f6277" />
        <ellipse cx="47" cy="43" rx="6" ry="8" fill="#a9d4ea" stroke="#3f6277" strokeWidth="2.2" />
      </svg>
    );
  }
  if (toolId === 'spo2') {
    return (
      <svg className="tool-art tool-custom-svg" viewBox="0 0 64 56" fill="none" aria-hidden="true">
        <path d="M10 30 Q14 14 34 12 L48 14 Q54 15 54 22 L54 27 H10 Z" fill="#e6f5fc" stroke="#3f6277" strokeWidth="2.6" strokeLinejoin="round" />
        <path d="M12 27 H53 L50 40 Q48 44 41 44 H19 Q12 44 10 34 Z" fill="#c7e4f4" stroke="#3f6277" strokeWidth="2.6" strokeLinejoin="round" />
        <rect x="20" y="15" width="23" height="10" rx="3" fill="#173847" />
        <text x="31.5" y="22.5" textAnchor="middle" fill="#6fe3b7" fontSize="8" fontWeight="800" fontFamily="sans-serif">92%</text>
        <circle cx="16" cy="34" r="3" fill="#ff7d93" />
      </svg>
    );
  }
  if (toolId === 'ehr') {
    return (
      <svg className="tool-art tool-custom-svg" viewBox="0 0 64 56" fill="none" aria-hidden="true">
        <rect x="13" y="9" width="38" height="40" rx="6" fill="#9bd5ee" stroke="#3c4b52" strokeWidth="2.6" />
        <rect x="18" y="14" width="28" height="31" rx="3" fill="#fffdf7" stroke="#3c4b52" strokeWidth="2" />
        <rect x="24" y="6" width="16" height="8" rx="3.5" fill="#dfe8ee" stroke="#3c4b52" strokeWidth="2.2" />
        <path d="M23 24 H41 M23 31 H39 M23 38 H33" stroke="#538fb2" strokeWidth="2.4" strokeLinecap="round" />
        <circle cx="43" cy="37" r="7" fill="#ffd9e6" stroke="#3c4b52" strokeWidth="2" />
        <path d="M43 34 V40 M40 37 H46" stroke="#cc4e75" strokeWidth="2.2" strokeLinecap="round" />
      </svg>
    );
  }
  if (toolId === 'hint') {
    return (
      <svg className="tool-art tool-custom-svg" viewBox="0 0 64 56" fill="none" aria-hidden="true">
        <path d="M32 10 C22.5 10 16 17 16 25 C16 30.5 19.2 34.8 23 37.5 C24.3 38.4 25 39.8 25 41.2 H39 C39 39.8 39.7 38.4 41 37.5 C44.8 34.8 48 30.5 48 25 C48 17 41.5 10 32 10 Z" fill="#fff2b8" stroke="#3c4b52" strokeWidth="2.6" strokeLinejoin="round" />
        <path d="M25.5 44.5 H38.5 M27.5 48.5 H36.5" stroke="#3c4b52" strokeWidth="2.5" strokeLinecap="round" />
        <path d="M27 25 Q29 18 35 17" stroke="#ffffff" strokeWidth="2.6" strokeLinecap="round" />
        <path d="M9 17 L13 19 M55 17 L51 19 M32 4 V7" stroke="#e09a2b" strokeWidth="2.4" strokeLinecap="round" />
      </svg>
    );
  }
  return <span className="tool-text-symbol">{toolId}</span>;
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
          {tools.map((tool, index) => { const active = selectedId === tool.id; const guided = tutorial?.toolId === tool.id; return <button key={tool.id} data-tool-id={tool.id} className={`${active ? 'selected' : ''} ${guided ? 'tutorial-tool' : ''}`} onPointerDown={event => onPointerDown(tool, event)} onClick={event => onClick(tool, event)} disabled={!interactive} aria-pressed={active} aria-describedby={guided && tutorial ? 'tool-drag-tutorial' : undefined} aria-label={`ลาก ${tool.name} ไปยังผู้ป่วย หรือแตะเลือกแล้วแตะจุดตรวจ (คีย์ลัด ${index + 1})`} title={`ลาก ${tool.name} ไปยังผู้ป่วย หรือกด [${index + 1}]`}><span className="tool-pad"><span className="tool-grip" aria-hidden="true"><GripHorizontal size={11} /></span>{tool.sprite ? <img className="tool-art" src={tool.sprite} alt="" draggable="false" /> : <ToolCustomArt toolId={tool.id} />}</span><span className="tool-slot-label"><span className="tool-name-full">{tool.name}</span><span className="tool-name-compact">{compactLabels[tool.id] ?? tool.name}</span></span><kbd>{index + 1}</kbd>{dragging && active && <span className="tool-held-label">ถืออยู่</span>}</button>; })}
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
