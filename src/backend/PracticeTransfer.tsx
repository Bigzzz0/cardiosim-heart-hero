import { useRef, useState } from 'react';
import { loadRound, type CourseSession } from '../course/session';
import { readGameReturn } from '../types/cardioGameBridge';
import { exportPractice, importPractice, transferable } from './portableCheckpoint';

const outcomes = {
  imported: 'นำเข้าแล้ว เปิดรอบนี้ เลือกเคสเดิม แล้วกดเล่นต่อ',
  mismatch: 'ไฟล์นี้เป็นของบัญชีหรือรอบอื่น โปรดเลือกรอบเดิม',
  changed: 'รอบนี้เปลี่ยนไปแล้ว กรุณากลับมาเปิดประวัติอีกครั้ง',
  mixed: 'นำเข้าเฉพาะเคสที่ยังไม่มีจุดเล่นต่อในเครื่อง',
  exists: 'มีจุดเล่นต่อในเครื่องอยู่แล้ว จึงไม่ได้เขียนทับ',
  partial: 'นำเข้าได้บางเคส โปรดตรวจพื้นที่จัดเก็บแล้วลองอีกครั้ง',
  full: 'เขียนข้อมูลไม่ได้ โปรดตรวจพื้นที่และสิทธิ์จัดเก็บ',
};

export function PracticeTransfer({ round, disabled }: { round: CourseSession; disabled: boolean }) {
  const picker = useRef<HTMLInputElement>(null);
  const [message, setMessage] = useState('');
  const [working, setWorking] = useState(false);
  if (!transferable(round)) return null;

  async function stillCurrent() {
    const current = await loadRound(round.id);
    const handoff = readGameReturn();
    return !!picker.current && !!current && current.owner === round.owner &&
      current.writeRevision === round.writeRevision && current.gameStorageId === round.gameStorageId &&
      transferable(current) && !(handoff?.roundId === round.id && handoff.pendingResult);
  }

  async function transfer(file?: File) {
    setWorking(true);
    try {
      if (file) {
        setMessage(outcomes[await importPractice(round, file, localStorage, stillCurrent)]);
        return;
      }
      const blob = await exportPractice(round, localStorage);
      if (!blob) { setMessage('เครื่องนี้ยังไม่มีจุดเล่นต่อกลางเคสสำหรับรอบนี้'); return; }
      if (!await stillCurrent()) { setMessage(outcomes.changed); return; }
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      link.download = 'CardioSim-practice.json';
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 1000);
      setMessage('นำไฟล์ไปเปิดในบัญชีและรอบเดียวกันบนเครื่องใหม่');
    } catch {
      setMessage(file ? 'อ่านไฟล์ไม่ได้ โปรดใช้ไฟล์จุดเล่นต่อที่ส่งออกจากเกม' : 'ส่งออกไม่ได้ ตรวจสิทธิ์จัดเก็บข้อมูลแล้วลองอีกครั้ง');
    } finally { setWorking(false); }
  }

  return <details className="backend-data-notice be-transfer">
    <summary>ย้ายจุดเล่นต่อกลางเคส</summary>
    <p>จุดเล่นต่ออยู่ในเครื่องเท่านั้น ออกจากห้องผู้ป่วยก่อนส่งออก แล้วนำไฟล์ไปเปิดในรอบเดียวกันบนเครื่องใหม่
      ไฟล์มีข้อมูลการฝึกและคำตอบ โปรดเก็บเป็นส่วนตัวและใช้เฉพาะไฟล์ของคุณ</p>
    <div className="backend-entry-buttons">
      <button type="button" disabled={disabled || working} onClick={() => void transfer()}>ส่งออกจุดเล่นต่อ</button>
      <button type="button" disabled={disabled || working} onClick={() => picker.current?.click()}>นำเข้าจุดเล่นต่อ</button>
      <input type="file" hidden ref={picker} accept=".json,application/json" onChange={event => {
        const file = event.target.files?.[0];
        event.target.value = '';
        if (file && !disabled && !working) void transfer(file);
      }} />
    </div>
    {message && <p role="status">{message}</p>}
  </details>;
}
