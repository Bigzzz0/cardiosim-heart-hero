import React from 'react';
import { ArrowRight, ClipboardList } from 'lucide-react';
import { clinicalAudio } from '../../services/clinicalAudioEngine';
import { IllustratedButton } from '../ui/IllustratedButton';
import { ASSETS } from '../../constants/assets';
import '../../illustrated-entry.css';

interface Stage3ScenarioSelectProps { onSelectScenario: (scenarioId: string) => void; }

const scenarios = [
  {
    id: 'case-01',
    number: 1,
    status: 'เคสหลัก',
    avatar: ASSETS.patients.patientCase02,
    avatarMode: 'patient',
    title: 'หัวใจล้มเหลวกำเริบร่วมกับภาวะน้ำเกิน',
    patient: 'หญิง 65 ปี · Chronic Heart Failure, Hypertension',
    description: 'ผู้ป่วยเหนื่อยหอบ นอนราบไม่ได้ น้ำหนักเพิ่มและขาบวม ฝึกประเมินและดูแลเมื่ออาการเปลี่ยนแปลง',
    skills: ['ตรวจร่างกาย', '12-Lead EKG', 'บริหารยา', 'บันทึก I/O'],
    note: 'สถานการณ์สาธิต พร้อมระบบประเมินผล',
  },
  {
    id: 'case-02',
    number: 2,
    status: 'เคสทางเลือก',
    avatar: ASSETS.handover.crisisAlertScene,
    avatarMode: 'alert',
    title: 'AF with RVR ร่วมกับภาวะหัวใจล้มเหลวกำเริบ',
    patient: 'ชาย 68 ปี · Heart Failure, Hypertension',
    description: 'ผู้ป่วยใจสั่น เหนื่อยหอบ นอนราบไม่ได้ 2 ชั่วโมงก่อนมาโรงพยาบาล ฝึกประเมินผู้ป่วยและช่วยชีวิตเมื่อคลำชีพจรไม่ได้',
    skills: ['ประเมิน ABC', 'ความปลอดภัยของยา', 'สมดุล I/O', 'CPR & EKG'],
    note: 'รอบฝึกบันทึกคำตอบ',
  },
];

export const Stage3ScenarioSelect: React.FC<Stage3ScenarioSelectProps> = ({ onSelectScenario }) => (
  <section className="illustrated-scenarios" aria-labelledby="scenario-heading">
    <div className="illustrated-case-board">
      <img className="illustrated-case-brand" src={ASSETS.ui.logo} alt="CardioSim" />
      <h1 id="scenario-heading">เลือกเคสผู้ป่วย</h1>
      <div className="illustrated-case-grid">
        {scenarios.map(scenario => (
          <article key={scenario.id} className="illustrated-case-card">
            <div className="illustrated-case-meta">
              <span className="case-chip-id">CASE 0{scenario.number}</span>
              <span className="case-chip-status">{scenario.status}</span>
            </div>
            <div className={`illustrated-case-portrait illustrated-case-portrait--${scenario.avatarMode}`}>
              <img src={scenario.avatar} alt="" aria-hidden="true" draggable={false} />
            </div>
            <h2>{scenario.title}</h2>
            <p className="illustrated-case-patient">{scenario.patient}</p>
            <p>{scenario.description}</p>
            <div className="illustrated-case-skills" aria-label="ทักษะที่ฝึก">
              <ClipboardList size={15} aria-hidden="true" />
              <div className="case-skill-tags">
                {scenario.skills.map(skill => (
                  <span key={skill}>{skill}</span>
                ))}
              </div>
            </div>
            <small>{scenario.note}</small>
            <IllustratedButton
              onClick={() => {
                clinicalAudio.playHeartBeep(880, 0.1);
                onSelectScenario(scenario.id);
              }}
            >
              เริ่มเล่นสถานการณ์ที่ {scenario.number} <ArrowRight size={18} aria-hidden="true" />
            </IllustratedButton>
          </article>
        ))}
      </div>
    </div>
  </section>
);
