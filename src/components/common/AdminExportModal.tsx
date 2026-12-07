import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Database,
  Download,
  RefreshCw,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';
import {
  AdminResearchRow,
  fetchAdminResearchRows,
} from '../../services/cloudPersistenceService';
import { exportBulkResearchCSV } from '../../services/researchExporter';

interface AdminExportModalProps {
  isOpen: boolean;
  onClose: () => void;
}

type CaseFilter = 'all' | 'case-01' | 'case-02';

export const AdminExportModal: React.FC<AdminExportModalProps> = ({ isOpen, onClose }) => {
  const [rows, setRows] = useState<AdminResearchRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [caseFilter, setCaseFilter] = useState<CaseFilter>('all');

  const loadRows = async () => {
    setLoading(true);
    setError(null);
    const result = await fetchAdminResearchRows();
    if (result.error) {
      setError(result.error);
    } else {
      setRows(result.rows);
    }
    setLoading(false);
  };

  useEffect(() => {
    if (!isOpen) return;
    void loadRows();
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  const filteredRows = useMemo(() => {
    if (caseFilter === 'all') return rows;
    return rows.filter((row) => row.case_id === caseFilter);
  }, [rows, caseFilter]);

  const stats = useMemo(() => {
    const uniqueUsers = new Set(filteredRows.map((r) => r.user_id)).size;
    const completed = filteredRows.filter((r) => r.case_status === 'completed').length;
    const inProgress = filteredRows.length - completed;
    return { uniqueUsers, total: filteredRows.length, completed, inProgress };
  }, [filteredRows]);

  if (!isOpen) return null;

  const handleExport = () => {
    const prefix =
      caseFilter === 'all'
        ? 'cardiosim_spss_all_cases'
        : `cardiosim_spss_${caseFilter}`;
    exportBulkResearchCSV(filteredRows, prefix);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#142c3d]/70 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5 overflow-y-auto animate-in fade-in duration-150"
      role="dialog"
      aria-modal="true"
      aria-labelledby="admin-export-title"
    >
      <div
        className="bg-[#fffdf5] border-[3px] border-[#3f4b53] rounded-3xl max-w-4xl w-full p-4 sm:p-6 relative my-auto"
        style={{
          boxShadow:
            'inset 0 0 0 4px #ffffff, inset 0 0 0 8px #9bd5ee, 0 10px 0 #3f4b5344, 0 24px 50px #0d243366',
        }}
      >
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3.5 border-b-2 border-[#d8eaf4]">
          <div className="flex items-center gap-2.5 text-[#173d5c]">
            <div className="w-9 h-9 rounded-full bg-[#e0f1fc] border-2 border-[#7eb7d0] flex items-center justify-center">
              <Database className="w-4 h-4 text-[#216c99]" />
            </div>
            <div>
              <h2 id="admin-export-title" className="text-base sm:text-lg font-extrabold leading-tight">
                ส่งออกข้อมูลวิจัยรวม (Admin SPSS Export)
              </h2>
              <p className="text-[11px] text-[#4a6c85] font-semibold flex items-center gap-1">
                <ShieldCheck className="w-3.5 h-3.5 text-[#1f6c4a]" />
                ดึงจาก View <code className="font-mono text-[#216c99]">v_research_spss_export</code> · 1 แถวล่าสุดต่อคนต่อเคส
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void loadRows()}
              disabled={loading}
              className="px-3 py-1.5 rounded-full border-2 border-[#7eb7d0] bg-[#edf7fc] text-[#173d5c] text-xs font-extrabold hover:bg-[#dff1fc] transition-colors flex items-center gap-1.5 disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              รีเฟรช
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="ปิดหน้าต่าง"
              className="w-9 h-9 rounded-full border-2 border-[#3f4b53] bg-[#fffdf5] text-[#2e5975] hover:bg-[#edf7fc] flex items-center justify-center transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Summary Stats */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 my-4">
          <div className="bg-[#f2f9fd] border-2 border-[#9ecbe2] rounded-2xl p-3 text-center">
            <span className="text-[11px] text-[#4b6d85] font-bold flex items-center justify-center gap-1">
              <Users className="w-3.5 h-3.5 text-[#216c99]" /> ผู้เรียนไม่ซ้ำ
            </span>
            <p className="text-xl font-black font-mono text-[#173d5c] mt-1">{stats.uniqueUsers}</p>
          </div>
          <div className="bg-[#f2f9fd] border-2 border-[#9ecbe2] rounded-2xl p-3 text-center">
            <span className="text-[11px] text-[#4b6d85] font-bold">รายการทั้งหมด</span>
            <p className="text-xl font-black font-mono text-[#173d5c] mt-1">{stats.total}</p>
          </div>
          <div className="bg-[#e5f5ec] border-2 border-[#7eb79c] rounded-2xl p-3 text-center">
            <span className="text-[11px] text-[#236246] font-bold">จบเคสแล้ว</span>
            <p className="text-xl font-black font-mono text-[#1f6c4a] mt-1">{stats.completed}</p>
          </div>
          <div className="bg-[#fff8e4] border-2 border-[#e3b96d] rounded-2xl p-3 text-center">
            <span className="text-[11px] text-[#7c5514] font-bold">กำลังเล่นค้าง</span>
            <p className="text-xl font-black font-mono text-[#a36a14] mt-1">{stats.inProgress}</p>
          </div>
        </div>

        {/* Filter Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div className="flex items-center gap-1.5">
            {([
              { id: 'all', label: 'ทุกเคส' },
              { id: 'case-01', label: 'Case 1' },
              { id: 'case-02', label: 'Case 2' },
            ] as const).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setCaseFilter(tab.id)}
                className={`px-3 py-1 rounded-full text-xs font-extrabold border-2 transition-colors ${
                  caseFilter === tab.id
                    ? 'bg-[#216c99] text-white border-[#154b6e]'
                    : 'bg-[#fffdf5] text-[#2e5975] border-[#b6d4e5] hover:border-[#6ea9cf]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
          <span className="text-[11px] text-[#4a6c85] font-semibold">
            ไฟล์ .CSV เข้ารหัส UTF-8 BOM เปิดภาษาไทยใน Excel / SPSS ได้ทันที
          </span>
        </div>

        {/* Error banner */}
        {error && (
          <div className="mb-3 p-3 rounded-2xl bg-[#fff0eb] border-2 border-[#de8a78] text-[#963b2a] text-xs font-bold flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>ไม่สามารถดึงข้อมูลได้: {error}</span>
          </div>
        )}

        {/* Preview Table */}
        <div className="overflow-x-auto max-h-64 rounded-2xl border-2 border-[#b6d4e5] bg-white mb-4">
          <table className="w-full text-left text-xs border-collapse">
            <thead className="bg-[#edf7fc] text-[#173d5c] sticky top-0">
              <tr>
                <th className="py-2 px-3 font-extrabold border-b border-[#b6d4e5]">รหัส นศ.</th>
                <th className="py-2 px-3 font-extrabold border-b border-[#b6d4e5]">ชื่อ–นามสกุล</th>
                <th className="py-2 px-3 font-extrabold border-b border-[#b6d4e5]">เคส</th>
                <th className="py-2 px-3 font-extrabold border-b border-[#b6d4e5]">สถานะ</th>
                <th className="py-2 px-3 font-extrabold border-b border-[#b6d4e5] text-center">Pre / Post</th>
                <th className="py-2 px-3 font-extrabold border-b border-[#b6d4e5] text-center">Survey</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-[#5b7b91] font-semibold">
                    กำลังโหลดข้อมูลจาก Supabase...
                  </td>
                </tr>
              ) : filteredRows.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-[#5b7b91] font-semibold">
                    ยังไม่มีข้อมูลการเล่นในตัวกรองนี้
                  </td>
                </tr>
              ) : (
                filteredRows.slice(0, 15).map((row) => (
                  <tr
                    key={`${row.user_id}-${row.case_id}`}
                    className="border-b border-[#eef5fa] hover:bg-[#f7fbfe]"
                  >
                    <td className="py-2 px-3 font-mono font-bold text-[#216c99]">
                      {row.student_id}
                    </td>
                    <td className="py-2 px-3 text-[#173d5c] font-semibold max-w-[180px] truncate">
                      {row.student_name}
                    </td>
                    <td className="py-2 px-3 font-mono text-[#2e5975]">{row.case_id}</td>
                    <td className="py-2 px-3">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold border ${
                          row.case_status === 'completed'
                            ? 'bg-[#e5f5ec] border-[#7eb79c] text-[#1f6c4a]'
                            : 'bg-[#fff6dd] border-[#edbd6d] text-[#7a5414]'
                        }`}
                      >
                        {row.case_status === 'completed'
                          ? 'จบแล้ว'
                          : row.current_mission || 'กำลังเล่น'}
                      </span>
                    </td>
                    <td className="py-2 px-3 font-mono text-center text-[#173d5c]">
                      {row.pre_test_score ?? '—'} / {row.post_test_score ?? '—'}
                    </td>
                    <td className="py-2 px-3 font-mono text-center text-[#173d5c]">
                      {row.survey_overall_mean != null
                        ? `${row.survey_overall_mean.toFixed(2)}`
                        : '—'}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Footer Actions */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t-2 border-[#d8eaf4]">
          <span className="text-[11px] text-[#4a6c85] font-semibold">
            {filteredRows.length > 15
              ? `แสดงตัวอย่าง 15 รายการล่าสุด จากทั้งหมด ${filteredRows.length} รายการ (CSV จะรวมครบทุกแถว)`
              : `รวมทั้งหมด ${filteredRows.length} รายการ`}
          </span>
          <div className="flex items-center gap-2 ml-auto">
            <button
              type="button"
              onClick={onClose}
              className="game-action-btn game-action-btn--secondary"
            >
              ปิด
            </button>
            <button
              type="button"
              onClick={handleExport}
              disabled={loading || filteredRows.length === 0}
              className="game-action-btn game-action-btn--success disabled:opacity-50"
            >
              <Download className="w-4 h-4" />
              <span>ดาวน์โหลด SPSS .CSV รวม ({filteredRows.length} แถว)</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
