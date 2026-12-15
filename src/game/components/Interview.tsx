import React, { useState } from 'react';
import type { CaseEngine } from '../core/CaseEngine';

export function Interview({ engine, onFinish }: { engine: CaseEngine; onFinish: () => void }) {
  const questions = engine.config.findings.filter(f => f.interview);
  const asked = engine.chart.filter(f => f.interview);
  const [reading, setReading] = useState('');
  const current = asked.find(q => q.id === reading) ?? asked[asked.length - 1];
  const count = asked.filter(q => q.interview === 'relevant').length;
  const total = questions.filter(q => q.interview === 'relevant').length;
  if (!questions.length) return null;
  return <section className="interview-sheet" aria-label="ซักประวัติผู้ป่วย">
    <header><b>เลือกคำถามที่เกี่ยวกับอาการ</b><strong>{count} / {total}</strong></header>
    <div className="interview-reply" aria-live="polite">
      {current ? <>“{current.text}”<small>{current.interview === 'other' ? 'ประเด็นนี้ยังไม่เกี่ยวกับอาการหลัก ลองถามเรื่องอื่น' : '✓ บันทึกคำตอบลงแฟ้มแล้ว'}</small></> : 'แตะคำถามด้านล่างเพื่อฟังคำตอบจากผู้ป่วย'}
    </div>
    <div className="interview-choices">{questions.map(q => {
      const answered = asked.some(entry => entry.id === q.id);
      return <button type="button" key={q.id} data-question={q.id} aria-pressed={answered}
        onClick={() => { engine.askPatient(q.id); setReading(q.id); }}>
        {answered ? (q.interview === 'other' ? '↺ ' : '✓ ') : ''}{q.title}
      </button>;
    })}</div>
    {count === total && <button className="primary" onClick={onFinish}>เริ่มประเมิน</button>}
  </section>;
}
