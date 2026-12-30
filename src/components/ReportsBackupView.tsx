import React, { useEffect, useState } from 'react';
import { CheckCircle, Database, Download, HardDrive, Printer, RotateCcw, ShieldCheck } from 'lucide-react';
import { downloadBackup, erpRpc, isElectronRuntime } from '../services/apiClient';
import { CloudErrorBoundary } from './CloudErrorBoundary';
import { CloudSyncPanel } from './CloudSyncPanel';

interface ReportsCenterProps {
  onOpenPrintTarget: (module: string, subTab?: string) => void;
  isModuleAllowed?: (module: string) => boolean;
}

const PRINT_DOCUMENTS: Array<{ title: string; orientation: string; category: string; module: string; subTab?: string }> = [
  { title: 'Student Register', orientation: 'A4 Landscape', category: 'Students', module: 'students', subTab: 'register' },
  { title: 'Student Profile', orientation: 'A4 Portrait', category: 'Students', module: 'students', subTab: 'profile' },
  { title: 'Student ID Card', orientation: 'A4 Card Grid', category: 'Students', module: 'students', subTab: 'idcard' },
  { title: 'Transfer Certificate (TC)', orientation: 'A4 Portrait', category: 'Students', module: 'students', subTab: 'tc' },
  { title: 'Fee Receipt', orientation: 'A4 Portrait', category: 'Finance', module: 'fees', subTab: 'collect' },
  { title: 'Fee Defaulter Notice', orientation: 'A4 Portrait', category: 'Finance', module: 'fees', subTab: 'defaulters' },
  { title: 'Fee Ledger', orientation: 'A4 Portrait', category: 'Finance', module: 'fees', subTab: 'collect' },
  { title: 'Daybook', orientation: 'A4 Portrait', category: 'Accounting', module: 'accounting', subTab: 'daybook' },
  { title: 'Cashbook', orientation: 'A4 Portrait', category: 'Accounting', module: 'accounting', subTab: 'cashbook' },
  { title: 'Account Ledger', orientation: 'A4 Portrait', category: 'Accounting', module: 'accounting', subTab: 'ledger' },
  { title: 'Report Card (Half-Yearly / Annual)', orientation: 'A4 Portrait', category: 'Academics', module: 'report_card', subTab: 'report_card' },
  { title: 'Cumulative Marksheet', orientation: 'A4 Landscape', category: 'Academics', module: 'cumulative', subTab: 'cumulative' },
  { title: 'Merit List', orientation: 'A4 Portrait', category: 'Academics', module: 'merit', subTab: 'merit' },
  { title: 'Result Analysis', orientation: 'A4 Portrait', category: 'Academics', module: 'merit', subTab: 'merit' },
  { title: 'Classwise Blank Marks Slip', orientation: 'A4 Portrait / Landscape', category: 'Exams', module: 'merit', subTab: 'blank_slip' },
  { title: 'Student Progress Card', orientation: 'A4 Portrait', category: 'Academics', module: 'progress', subTab: 'progress' },
  { title: 'Attendance Register', orientation: 'A4 Portrait', category: 'Attendance', module: 'attendance', subTab: 'register' },
  { title: 'Class / Teacher / Room Timetable', orientation: 'A4 Landscape', category: 'Operations', module: 'timetable', subTab: 'timetable' },
  { title: 'Admit Card', orientation: 'A4 Portrait', category: 'Exams', module: 'admit_cards', subTab: 'admit_cards' },
  { title: 'Exam Seating Plan', orientation: 'A4 Landscape', category: 'Exams', module: 'seating', subTab: 'seating' },
  { title: 'Desk Slips (3×2 = 6 per A4)', orientation: 'A4 Portrait', category: 'Exams', module: 'desk_slips', subTab: 'desk_slips' },
  { title: 'Exam Room Board', orientation: 'A4 Portrait', category: 'Exams', module: 'room_board', subTab: 'room_board' },
  { title: 'Principal Executive Report', orientation: 'A4 Portrait', category: 'Governance', module: 'principal', subTab: 'report' },
];

export const ReportsCenterView: React.FC<ReportsCenterProps> = ({ onOpenPrintTarget, isModuleAllowed }) => {
  const visibleDocs = PRINT_DOCUMENTS.filter((doc) => (isModuleAllowed ? isModuleAllowed(doc.module) : true));
  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-xl p-5">
        <h3 className="text-base font-bold text-[#0B1F3A]">Centralized Reports & Print Center</h3>
        <p className="text-xs text-slate-600 mt-1">
          Each printable document opens in its own dedicated A4 school-branded layout with print preview, PDF export, and Excel export where applicable.
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {visibleDocs.map((doc) => (
          <div key={doc.title} className="bg-white border border-slate-200 rounded-xl p-4 flex items-center justify-between gap-3 hover:border-[#0B1F3A]/40 transition-colors">
            <div className="min-w-0">
              <p className="text-xs text-[#A67C24] font-semibold">{doc.category} · {doc.orientation}</p>
              <h4 className="text-sm font-bold text-[#0B1F3A] truncate mt-0.5">{doc.title}</h4>
            </div>
            <button
              onClick={() => onOpenPrintTarget(doc.module, doc.subTab)}
              className="px-3 py-1.5 bg-[#0B1F3A] text-white text-xs font-semibold rounded-lg hover:bg-[#132D52] flex items-center gap-1.5 shrink-0"
            >
              <Printer className="w-3.5 h-3.5" /> Open
            </button>
          </div>
        ))}
      </div>
    </div>
  );
};

export const BackupRestoreView: React.FC<{ sessionId?: number; masters?: any; readOnly?: boolean }> = ({
  sessionId,
  masters,
  readOnly = false,
}) => {
  const [data, setData] = useState<{ storagePaths: any; backups: any[] }>({ storagePaths: null, backups: [] });
  const [exeZipInfo, setExeZipInfo] = useState<{
    exists: boolean;
    fileName: string;
    sizeBytes: number;
    updatedAt: string | null;
    version?: number;
  } | null>(null);
  const [downloadingZip, setDownloadingZip] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [loading, setLoading] = useState(false);
  const isElectron = isElectronRuntime();

  const loadBackups = async () => {
    try {
      const res = await erpRpc('backups:list');
      setData(res);
    } catch (e: any) {
      setErr(e.message);
    }
  };

  const loadExeZipInfo = async () => {
    if (isElectron) return;
    try {
      const res = await fetch('/api/download/exe-builder/info', { cache: 'no-store' });
      if (!res.ok) return;
      const info = await res.json();
      setExeZipInfo(info);
    } catch {
      // Non-fatal metadata check
    }
  };

  useEffect(() => {
    loadBackups();
    loadExeZipInfo();
  }, []);

  const handleCreate = async (backupType: 'Manual' | 'Automatic' | 'Pre-Update') => {
    setLoading(true);
    setMsg('');
    setErr('');
    try {
      const res = await erpRpc('backups:create', { backupType });
      setMsg(`Created ${backupType} backup: ${res.fileName} (${(res.sizeBytes / 1024).toFixed(1)} KB). SHA-256 verified.`);
      loadBackups();
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setLoading(false);
    }
  };

  const handleVerify = async (id: number) => {
    setMsg('');
    setErr('');
    try {
      const res = await erpRpc('backups:verify', { backupId: id });
      setMsg(
        `Verified ${res.fileName}: SHA-256 ${res.hashMatches ? 'MATCHED' : 'MISMATCH'} · ${res.studentCount} student records intact.`
      );
    } catch (e: any) {
      setErr(e.message);
    }
  };

  const handleRestore = async (id: number) => {
    setMsg('');
    setErr('');
    try {
      const res = await erpRpc('backups:restore', { backupId: id });
      setMsg(res.message);
      loadBackups();
    } catch (e: any) {
      setErr(e.message);
    }
  };

  const handleDownload = async (id: number, fileName: string) => {
    setErr('');
    try {
      await downloadBackup(id, fileName);
    } catch (e: any) {
      setErr(e?.message || 'Backup export failed.');
    }
  };

  const handleDownloadExeZip = async () => {
    setDownloadingZip(true);
    setMsg('');
    setErr('');
    try {
      const versionParam = exeZipInfo?.version || Date.now();
      const res = await fetch(`/api/download/exe-builder?v=${versionParam}`, { cache: 'no-store' });
      if (!res.ok) {
        const j = await res.json().catch(() => ({}));
        throw new Error(j.error || 'EXE Builder ZIP download failed.');
      }
      const blob = await res.blob();
      const fileName = exeZipInfo?.fileName || 'SGTB-Platinum-School-ERP-EXE-Builder.zip';
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setMsg(`Downloaded latest ${fileName} (${(blob.size / (1024 * 1024)).toFixed(2)} MB). Extract karke Windows EXE ke liye BUILD_EXE.bat ya Android APK ke liye HOW_TO_BUILD_APK.txt / GitHub Actions use karein.`);
    } catch (e: any) {
      setErr(e?.message || 'Unable to download EXE Builder ZIP.');
    } finally {
      setDownloadingZip(false);
    }
  };

  const exeZipMetaLabel = exeZipInfo?.exists
    ? `${(exeZipInfo.sizeBytes / (1024 * 1024)).toFixed(2)} MB${
        exeZipInfo.updatedAt
          ? ` · Updated ${new Date(exeZipInfo.updatedAt).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}`
          : ''
      }`
    : '';

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <h3 className="text-base font-bold text-[#0B1F3A] flex items-center gap-2">
            <Database className="w-4 h-4 text-[#C89B3C]" /> Data-Safe Backup, Restore & Storage Paths
          </h3>
          <p className="text-xs text-slate-600 mt-1">
            All school data (students, fees, accounting, marks, attendance, timetable, masters, settings, audit logs) is stored outside the application executable folder so EXE rebuilds or updates never erase data.
          </p>
        </div>

        <div className="flex flex-wrap gap-2 shrink-0">
          {!isElectron && (
            <button
              type="button"
              disabled={downloadingZip}
              onClick={handleDownloadExeZip}
              title={exeZipMetaLabel ? `Includes Windows EXE + Android APK Builder (${exeZipMetaLabel})` : 'Includes Windows EXE + Android APK Builder'}
              className="px-4 py-2 bg-[#C89B3C] text-[#0B1F3A] text-xs font-bold rounded-lg hover:bg-[#DCB860] inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{downloadingZip ? 'Downloading ZIP...' : 'Download EXE & APK Builder ZIP'}</span>
            </button>
          )}
          {!readOnly && (
            <>
              <button
                disabled={loading}
                onClick={() => handleCreate('Manual')}
                className="px-4 py-2 bg-[#0B1F3A] text-white text-xs font-semibold rounded-lg hover:bg-[#132D52] disabled:opacity-50"
              >
                Create Manual Backup
              </button>
              <button
                disabled={loading}
                onClick={() => handleCreate('Pre-Update')}
                className="px-3.5 py-2 border border-slate-300 text-xs font-semibold rounded-lg hover:bg-slate-50"
              >
                Pre-Update Snapshot
              </button>
            </>
          )}
        </div>
      </div>

      {msg && <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-800">{msg}</div>}
      {err && <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">{err}</div>}

      {readOnly ? (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 text-xs text-amber-900">
          View-Only Access: Principal account sirf backup history aur integrity status dekh aur verify kar sakta hai. Backup create, restore, cloud upload ya raw database export sirf Super Admin kar sakta hai.
        </div>
      ) : (
        <CloudErrorBoundary>
          <CloudSyncPanel mode="admin" sessionId={sessionId} masters={masters} onBackupRestored={loadBackups} />
        </CloudErrorBoundary>
      )}

      {data.storagePaths && (
        <div className="bg-white border border-slate-200 rounded-xl p-4 grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
          <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
            <p className="font-semibold text-[#0B1F3A] flex items-center gap-1.5"><HardDrive className="w-3.5 h-3.5" /> Database Folder</p>
            <p className="font-mono text-[11px] text-slate-600 break-all mt-1">{data.storagePaths.databaseFile}</p>
          </div>
          <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
            <p className="font-semibold text-[#0B1F3A]">Backups Folder</p>
            <p className="font-mono text-[11px] text-slate-600 break-all mt-1">{data.storagePaths.backupsDir}</p>
          </div>
          <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
            <p className="font-semibold text-[#0B1F3A]">Documents Folder</p>
            <p className="font-mono text-[11px] text-slate-600 break-all mt-1">{data.storagePaths.documentsDir}</p>
          </div>
        </div>
      )}

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3 border-b border-slate-200 flex justify-between items-center text-xs">
          <span className="font-bold text-[#0B1F3A]">Backup History (Never Silently Overwritten)</span>
          <span className="text-slate-500">{data.backups.length} snapshots</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="py-2.5 px-3 text-left">File Name</th>
                <th className="py-2.5 px-3 text-left">Type</th>
                <th className="py-2.5 px-3 text-right">Size</th>
                <th className="py-2.5 px-3 text-left">Date</th>
                <th className="py-2.5 px-3 text-left">SHA-256 Checksum</th>
                <th className="py-2.5 px-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.backups.map((b) => (
                <tr key={b.id} className="hover:bg-slate-50">
                  <td className="py-2 px-3 font-mono font-medium text-slate-900">{b.fileName}</td>
                  <td className="py-2 px-3">{b.backupType}</td>
                  <td className="py-2 px-3 text-right font-mono tabular-nums">{(b.sizeBytes / 1024).toFixed(1)} KB</td>
                  <td className="py-2 px-3 font-mono text-slate-600">{b.createdAt}</td>
                  <td className="py-2 px-3 font-mono text-[11px] text-slate-500 truncate max-w-[160px]">{b.sha256}</td>
                  <td className="py-2 px-3 text-right space-x-2 whitespace-nowrap">
                    <button onClick={() => handleVerify(b.id)} className="text-emerald-700 font-semibold hover:underline inline-flex items-center gap-0.5">
                      <CheckCircle className="w-3 h-3" /> Verify
                    </button>
                    {!readOnly && (
                      <>
                        <button onClick={() => handleDownload(b.id, b.fileName)} className="text-[#0B1F3A] font-semibold hover:underline inline-flex items-center gap-0.5">
                          <Download className="w-3 h-3" /> Export
                        </button>
                        <button onClick={() => handleRestore(b.id)} className="text-amber-800 font-semibold hover:underline inline-flex items-center gap-0.5">
                          <RotateCcw className="w-3 h-3" /> Safe Restore
                        </button>
                      </>
                    )}
                  </td>
                </tr>
              ))}
              {data.backups.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-500">
                    Click "Create Manual Backup" to save your first verified database snapshot.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 text-xs text-slate-700 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <ShieldCheck className="w-4 h-4 text-[#0B1F3A] shrink-0 mt-0.5" />
          <div>
            <p className="font-bold text-[#0B1F3A]">Safe EXE Rebuild & Update Guarantee</p>
            <p className="mt-0.5">
              Running <code>BUILD_EXE.bat</code> or installing a newer Windows NSIS installer replaces only the application binaries. Your SQLite database and backups remain untouched in <code>%APPDATA%\SGTBPlatinumSchoolERP\</code>, and schema upgrades automatically generate a <code>Pre-Migration</code> backup first.
            </p>
            {!isElectron && exeZipMetaLabel && (
              <p className="mt-1 text-[11px] font-medium text-emerald-700">
                Latest EXE Builder ZIP ready: {exeZipMetaLabel}
              </p>
            )}
          </div>
        </div>
        {!isElectron && (
          <button
            type="button"
            disabled={downloadingZip}
            onClick={handleDownloadExeZip}
            className="px-3.5 py-2 bg-[#0B1F3A] text-white font-semibold rounded-lg hover:bg-[#132D52] inline-flex items-center gap-1.5 shrink-0 self-start sm:self-center disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5 text-[#F4C44E]" />
            <span>{downloadingZip ? 'Downloading...' : 'Download EXE Builder (.zip)'}</span>
          </button>
        )}
      </div>
    </div>
  );
};
