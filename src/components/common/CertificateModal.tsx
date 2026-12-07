import React, { useEffect, useState } from 'react';
import { Award, Printer, X, Edit3 } from 'lucide-react';
import { StudentProfile } from '../../types/game';
import { ASSETS } from '../../constants/assets';
import '../ui/supplied-documents.css';
import confetti from 'canvas-confetti';

interface CertificateModalProps {
  isOpen: boolean;
  onClose: () => void;
  student?: StudentProfile;
  preScore?: number;
  postScore?: number;
  gain?: number;
}

const DEFAULT_STUDENT: StudentProfile = {
  studentId: '66010204',
  name: 'พว. ณัฐชา พงษ์ไพศาล',
  institution: 'คณะพยาบาลศาสตร์ มหาวิทยาลัยขอนแก่น',
};

export const CertificateModal: React.FC<CertificateModalProps> = ({
  isOpen,
  onClose,
  student = DEFAULT_STUDENT,
}) => {
  const [editableStudent, setEditableStudent] = useState<StudentProfile>(student);
  const [isEditing, setIsEditing] = useState(false);

  useEffect(() => {
    if (isOpen) {
      try {
        confetti.reset();
      } catch {
        // ignore
      }
      setEditableStudent({
        studentId: student.studentId || DEFAULT_STUDENT.studentId,
        name: student.name || DEFAULT_STUDENT.name,
        institution: student.institution || DEFAULT_STUDENT.institution,
      });
    }
  }, [isOpen, student]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handlePrint = () => {
    window.print();
  };

  const currentDate = new Date().toLocaleDateString('th-TH', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });

  return (
    <div className="certificate-modal-overlay fixed inset-0 z-50 bg-[#142c3d]/70 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4 overflow-y-auto animate-in fade-in duration-200">
      {/* Print-specific style injected into head */}
      <style>{`
        @media print {
          @page {
            size: A4 landscape;
            margin: 0;
          }
          body {
            margin: 0 !important;
            padding: 0 !important;
            background: #ffffff !important;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
          body * {
            visibility: hidden !important;
          }
          .certificate-modal-overlay,
          .certificate-modal-card,
          .certificate-print-scroll {
            position: static !important;
            margin: 0 !important;
            padding: 0 !important;
            border: none !important;
            background: transparent !important;
            box-shadow: none !important;
            overflow: visible !important;
          }
          .certificate-no-print {
            display: none !important;
          }
          .certificate-print-root,
          .certificate-print-root * {
            visibility: visible !important;
          }
          .certificate-print-root {
            position: fixed !important;
            left: 0 !important;
            top: 0 !important;
            width: 297mm !important;
            height: 210mm !important;
            max-width: 297mm !important;
            max-height: 210mm !important;
            margin: 0 !important;
            padding: 0 !important;
            border: none !important;
            box-shadow: none !important;
            border-radius: 0 !important;
            background: #ffffff !important;
            z-index: 999999 !important;
          }
        }
      `}</style>

      <div
        className="certificate-modal-card bg-[#fffdf5] border-[3px] border-[#3f4b53] rounded-3xl max-w-4xl w-full p-4 sm:p-6 relative my-auto"
        style={{
          boxShadow: 'inset 0 0 0 4px #ffffff, inset 0 0 0 8px #9bd5ee, 0 10px 0 #3f4b5344, 0 24px 50px #0d243366'
        }}
      >
        {/* Top Control Bar */}
        <div className="certificate-no-print flex flex-wrap items-center justify-between gap-3 pb-4 border-b-2 border-[#d8eaf4]">
          <div className="flex items-center gap-2 text-[#173d5c]">
            <Award className="w-5 h-5 text-[#c4831b]" />
            <h2 className="text-base sm:text-lg font-extrabold">
              พิมพ์ใบประกาศนียบัตร (Certificate of Achievement)
            </h2>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handlePrint}
              className="px-3.5 py-2 rounded-full border-2 border-[#166534] bg-[#dcfce7] text-[#14532d] text-xs font-extrabold hover:bg-[#bbf7d0] transition-colors flex items-center gap-1.5"
            >
              <Printer className="w-3.5 h-3.5" />
              พิมพ์ / PDF
            </button>
            <button
              type="button"
              onClick={() => setIsEditing(!isEditing)}
              className="px-3.5 py-2 rounded-full border-2 border-[#7eb7d0] bg-[#edf7fc] text-[#173d5c] text-xs font-extrabold hover:bg-[#dff1fc] transition-colors flex items-center gap-1.5"
            >
              <Edit3 className="w-3.5 h-3.5 text-[#216c99]" />
              {isEditing ? 'เสร็จสิ้นการแก้ไข' : 'แก้ไขชื่อผู้เรียน'}
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="ปิดหน้าต่าง"
              className="w-9 h-9 rounded-full border-2 border-[#3f4b53] bg-[#fffdf5] text-[#2e5975] hover:bg-[#edf7fc] flex items-center justify-center transition-colors"
              title="ปิดหน้าต่าง"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Quick Edit Fields (if editing) */}
        {isEditing && (
          <div className="certificate-no-print bg-[#f1f8fd] border-2 border-[#8eb6cf] rounded-2xl p-4 my-4 animate-in fade-in duration-150">
            <p className="text-xs text-[#216c99] font-extrabold mb-3 flex items-center gap-1.5">
              <Edit3 className="w-4 h-4" /> ปรับแต่งข้อมูลสำหรับแสดงบนใบประกาศ (พิมพ์ได้ทันที):
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="text-[11px] text-[#4a6c85] font-bold block mb-1">ชื่อ–นามสกุล</label>
                <input
                  type="text"
                  value={editableStudent.name}
                  onChange={(e) => setEditableStudent({ ...editableStudent, name: e.target.value })}
                  placeholder="เช่น พว. ณัฐชา พงษ์ไพศาล"
                  className="w-full bg-[#fffdf8] border-2 border-[#8eb6cf] rounded-xl px-3 py-1.5 text-xs text-[#173d5c] focus:outline-none focus:border-[#216c99]"
                />
              </div>
              <div>
                <label className="text-[11px] text-[#4a6c85] font-bold block mb-1">รหัสนักศึกษา</label>
                <input
                  type="text"
                  value={editableStudent.studentId}
                  onChange={(e) =>
                    setEditableStudent({ ...editableStudent, studentId: e.target.value })
                  }
                  placeholder="เช่น 66010204"
                  className="w-full bg-[#fffdf8] border-2 border-[#8eb6cf] rounded-xl px-3 py-1.5 text-xs text-[#173d5c] focus:outline-none focus:border-[#216c99]"
                />
              </div>
              <div>
                <label className="text-[11px] text-[#4a6c85] font-bold block mb-1">สถาบัน / คณะ</label>
                <input
                  type="text"
                  value={editableStudent.institution}
                  onChange={(e) =>
                    setEditableStudent({ ...editableStudent, institution: e.target.value })
                  }
                  placeholder="เช่น คณะพยาบาลศาสตร์ มหาวิทยาลัยขอนแก่น"
                  className="w-full bg-[#fffdf8] border-2 border-[#8eb6cf] rounded-xl px-3 py-1.5 text-xs text-[#173d5c] focus:outline-none focus:border-[#216c99]"
                />
              </div>
            </div>
          </div>
        )}

        {/* Certificate Printable Canvas Preview */}
        <div className="certificate-print-scroll overflow-x-auto my-4 py-2 flex justify-center">
          <div
            id="certificate-canvas"
            className="certificate-print-root relative bg-white shadow-2xl rounded-2xl overflow-hidden text-center text-slate-800"
            style={{
              width: '842px',
              height: '595px',
              minWidth: '842px',
              minHeight: '595px',
              aspectRatio: '842 / 595',
            }}
          >
            {/* Background Graphic Frame */}
            <img
              src={ASSETS.ui.certificateFrame}
              alt="CardioSim Certificate Frame"
              className="absolute inset-0 w-full h-full object-cover pointer-events-none select-none"
            />

            {/* Content Container (Layered to match official certificate PDF) */}
            <div className="relative z-10 w-full h-full flex flex-col justify-between px-16 pt-10 pb-14 select-none">
              {/* Header Titles */}
              <div className="pt-4">
                <h1
                  className="text-4xl sm:text-5xl font-black text-slate-900 uppercase"
                  style={{ letterSpacing: '0.14em' }}
                >
                  CERTIFICATE
                </h1>
                <p
                  className="text-base sm:text-lg font-bold text-slate-800 mt-1"
                  style={{ letterSpacing: '0.18em' }}
                >
                  Of Achievement
                </p>
                {/* Gold divider with 4-point star matching PDF */}
                <div className="flex items-center justify-center gap-2 max-w-xs mx-auto mt-3">
                  <div className="h-[1.5px] flex-1 bg-gradient-to-r from-transparent via-amber-500 to-amber-600" />
                  <span className="text-amber-600 text-xs leading-none" aria-hidden="true">
                    ✦
                  </span>
                  <div className="h-[1.5px] flex-1 bg-gradient-to-l from-transparent via-amber-500 to-amber-600" />
                </div>
              </div>

              {/* Presentation Line & Student Name */}
              <div className="my-auto py-1">
                <p className="text-sm text-slate-700 font-medium tracking-wide mb-3">
                  ขอมอบเกียรติบัตรฉบับนี้ให้ไว้เพื่อแสดงว่า
                </p>
                <div className="border-b-2 border-slate-800/80 max-w-md mx-auto pb-1.5 mb-2">
                  <h2 className="text-2xl sm:text-3xl font-extrabold text-blue-900 tracking-wide">
                    {editableStudent.name || DEFAULT_STUDENT.name}
                  </h2>
                </div>
                {(editableStudent.studentId || editableStudent.institution) && (
                  <p className="text-[11px] font-medium text-slate-600 tracking-wide">
                    {editableStudent.studentId && `รหัสนักศึกษา: ${editableStudent.studentId}`}
                    {editableStudent.studentId && editableStudent.institution && ' • '}
                    {editableStudent.institution}
                  </p>
                )}
              </div>

              {/* Achievement Body */}
              <div className="mb-3">
                <p className="text-sm text-slate-800 font-medium">
                  ผ่านเกณฑ์การประเมินการเรียนรู้จากเกมดิจิทัล
                </p>
                <p className="text-base sm:text-lg font-extrabold text-slate-900 tracking-wide mt-0.5">
                  CardioSim: Heart Hero Simulation
                </p>
                <p className="text-xs text-slate-600 mt-2">ให้ ณ วันที่ {currentDate}</p>
              </div>

              {/* Signatures (Project Advisors matching official PDF) */}
              <div className="pt-1 pb-2 max-w-xl mx-auto w-full text-center">
                <div className="grid grid-cols-2 gap-8">
                  <p className="text-xs font-bold text-slate-900 leading-tight">
                    รองศาสตราจารย์ ดร.วาสนา รวยสูงเนิน
                  </p>
                  <p className="text-xs font-bold text-slate-900 leading-tight">
                    ผู้ช่วยศาสตราจารย์ ดร.มะลิวรรณ ศิลารัตน์
                  </p>
                </div>
                <p className="mt-1 inline-block px-3 py-0.5 rounded-full bg-white/85 text-[11px] text-slate-800 font-bold shadow-sm">
                  อาจารย์ที่ปรึกษาโครงการ
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Bottom Actions Bar */}
        <div className="certificate-no-print flex flex-wrap items-center justify-between gap-3 pt-3 border-t-2 border-[#d8eaf4]">
          <div className="text-xs text-[#4a6c85] font-semibold">
            กดปุ่มเพื่อสั่งพิมพ์ลงกระดาษจริง หรือเลือก{' '}
            <span className="text-[#216c99] font-extrabold">&quot;Save as PDF&quot;</span> ในเบราว์เซอร์
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="game-action-btn game-action-btn--secondary"
            >
              ปิด
            </button>
            <button
              type="button"
              onClick={handlePrint}
              className="game-action-btn game-action-btn--success"
            >
              <Printer className="w-4 h-4" />
              <span>พิมพ์ใบประกาศนียบัตร (Print / PDF)</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
