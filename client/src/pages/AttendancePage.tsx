import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Check, Clock, Download, Save, Search } from 'lucide-react';
import type { AttendanceStatus } from '../shared/constants';
import { apiRequest, downloadAuthorizedFile } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { StackedProgressBar } from '../components/Charts';

interface BatchOption {
  id: string;
  name: string;
  subject: string;
  startTime: string;
  endTime: string;
}

interface RosterStudent {
  id: string;
  studentCode: string;
  name: string;
  classGrade: string | null;
  status: AttendanceStatus;
}

interface RegisterData {
  batch: BatchOption;
  month: string;
  dates: string[];
  rows: Array<{
    student: { id: string; studentCode: string; name: string };
    statuses: Record<string, string>;
    presentCount: number;
    absentCount: number;
    totalMarked: number;
    percentage: number;
  }>;
}

export function AttendancePage() {
  const { user, planInfo } = useAuth();
  const [searchParams] = useSearchParams();
  const [tab, setTab] = useState<'mark' | 'register'>('mark');

  const [batches, setBatches] = useState<BatchOption[]>([]);
  const [selectedBatchId, setSelectedBatchId] = useState(searchParams.get('batchId') || '');
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [month, setMonth] = useState(new Date().toISOString().slice(0, 7));

  const [roster, setRoster] = useState<RosterStudent[]>([]);
  const [rosterSearch, setRosterSearch] = useState('');
  const [rosterFilter, setRosterFilter] = useState<'all' | 'absent' | 'present'>('all');
  const [alreadyMarked, setAlreadyMarked] = useState(false);
  const [registerData, setRegisterData] = useState<RegisterData | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    apiRequest<BatchOption[]>('/api/v1/batches').then((list) => {
      setBatches(list);
      if (!selectedBatchId && list.length > 0) {
        setSelectedBatchId(list[0].id);
      }
      if (list.length === 0) setLoading(false);
    });
  }, [selectedBatchId]);

  const loadTabContent = useCallback(async () => {
    if (!selectedBatchId) return;
    setLoading(true);
    try {
      if (tab === 'mark') {
        const res = await apiRequest<{
          alreadyMarked: boolean;
          roster: RosterStudent[];
        }>(`/api/v1/attendance/batch/${selectedBatchId}?date=${date}`);
        setRoster(res.roster);
        setAlreadyMarked(res.alreadyMarked);
      } else {
        const res = await apiRequest<RegisterData>(
          `/api/v1/attendance/register/${selectedBatchId}?month=${month}`
        );
        setRegisterData(res);
      }
    } catch (err) {
      setBanner({ type: 'error', text: err instanceof Error ? err.message : 'Failed to load' });
    } finally {
      setLoading(false);
    }
  }, [selectedBatchId, tab, date, month]);

  useEffect(() => {
    void loadTabContent();
  }, [loadTabContent]);

  const setStudentStatus = (studentId: string, status: AttendanceStatus) => {
    setRoster((prev) =>
      prev.map((s) => (s.id === studentId ? { ...s, status } : s))
    );
  };

  const togglePresentAbsent = (studentId: string) => {
    setRoster((prev) =>
      prev.map((s) => {
        if (s.id !== studentId) return s;
        return { ...s, status: s.status === 'absent' ? 'present' : 'absent' };
      })
    );
  };

  const markAllPresent = () => {
    setRoster((prev) => prev.map((s) => ({ ...s, status: 'present' })));
  };

  const handleSubmit = async () => {
    if (!selectedBatchId || roster.length === 0) return;
    setSubmitting(true);
    setBanner(null);
    try {
      const res = await apiRequest<{
        markedCount: number;
        absentCount: number;
        alertsQueued: number;
        alertsCancelled: number;
        graceWindowMinutes: number;
      }>(`/api/v1/attendance/batch/${selectedBatchId}`, {
        method: 'POST',
        body: JSON.stringify({
          date,
          records: roster.map((r) => ({ studentId: r.id, status: r.status }))
        })
      });
      setAlreadyMarked(true);
      setBanner({
        type: 'success',
        text: `Attendance saved for ${res.markedCount} students (${res.absentCount} absent). ${
          res.alertsQueued > 0
            ? `${res.alertsQueued} WhatsApp absence alert(s) queued with ${res.graceWindowMinutes}-min grace window.`
            : ''
        }${res.alertsCancelled > 0 ? ` ${res.alertsCancelled} pending alert(s) cancelled.` : ''}`
      });
    } catch (err) {
      setBanner({ type: 'error', text: err instanceof Error ? err.message : 'Submit failed' });
    } finally {
      setSubmitting(false);
    }
  };

  const presentCount = roster.filter((r) => r.status === 'present').length;
  const absentCount = roster.filter((r) => r.status === 'absent').length;

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">One-Tap Attendance</h1>
          <p className="text-xs text-slate-500">
            All students default to Present — tap absentees and submit in under 60 seconds
          </p>
        </div>

        <div className="inline-flex bg-slate-200/70 p-1 rounded-xl self-start">
          <button
            onClick={() => setTab('mark')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold ${
              tab === 'mark' ? 'bg-white text-blue-900 shadow-sm' : 'text-slate-600'
            }`}
          >
            Mark Daily
          </button>
          <button
            onClick={() => setTab('register')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold ${
              tab === 'register' ? 'bg-white text-blue-900 shadow-sm' : 'text-slate-600'
            }`}
          >
            Monthly Register
          </button>
        </div>
      </div>

      {/* Controls */}
      <div className="bg-white rounded-2xl border border-slate-200 p-3 grid sm:grid-cols-3 gap-2.5">
        <select
          value={selectedBatchId}
          onChange={(e) => setSelectedBatchId(e.target.value)}
          className="px-3 py-2 border border-slate-300 rounded-xl text-xs font-semibold bg-white"
        >
          {batches.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name} ({b.startTime}–{b.endTime})
            </option>
          ))}
        </select>

        {tab === 'mark' ? (
          <input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="px-3 py-2 border border-slate-300 rounded-xl text-xs"
          />
        ) : (
          <input
            type="month"
            value={month}
            onChange={(e) => setMonth(e.target.value)}
            className="px-3 py-2 border border-slate-300 rounded-xl text-xs"
          />
        )}

        {tab === 'mark' ? (
          <button
            onClick={markAllPresent}
            className="px-3 py-2 rounded-xl border border-emerald-300 bg-emerald-50 text-emerald-800 text-xs font-semibold inline-flex items-center justify-center gap-1.5"
          >
            <Check className="h-4 w-4" />
            Reset All Present
          </button>
        ) : (
          user?.role === 'owner' &&
          planInfo?.excelExports &&
          selectedBatchId && (
            <button
              onClick={() =>
                void downloadAuthorizedFile(
                  `/api/v1/dashboard/exports/attendance/${selectedBatchId}.xlsx?month=${month}`,
                  `attendance-${month}.xlsx`
                )
              }
              className="px-3 py-2 rounded-xl border border-slate-300 bg-white text-slate-700 text-xs font-semibold inline-flex items-center justify-center gap-1.5"
            >
              <Download className="h-4 w-4" />
              Export Month Excel
            </button>
          )
        )}
      </div>

      {banner && (
        <div
          className={`rounded-xl p-3 text-xs font-medium border ${
            banner.type === 'success'
              ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
              : 'bg-red-50 text-red-700 border-red-200'
          }`}
        >
          {banner.text}
        </div>
      )}

      {tab === 'mark' ? (
        <div className="space-y-4">
          {/* Live Roster Visualization Bar */}
          {roster.length > 0 && (
            <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-2.5">
              <div className="flex items-center justify-between text-xs font-semibold">
                <span className="text-slate-700">
                  Live Batch Snapshot {alreadyMarked ? '• Saved' : '• Unsaved'}
                </span>
                <span className="text-slate-600">
                  <strong className="text-emerald-700">{presentCount}P</strong> /{' '}
                  <strong className="text-rose-600">{absentCount}A</strong> /{' '}
                  <span>{roster.length - presentCount - absentCount} Late-Leave</span>
                </span>
              </div>
              <StackedProgressBar
                segments={[
                  { label: 'Present', value: presentCount, color: '#10b981' },
                  { label: 'Absent', value: absentCount, color: '#ef4444' },
                  {
                    label: 'Late/Leave',
                    value: Math.max(0, roster.length - presentCount - absentCount),
                    color: '#f59e0b'
                  }
                ]}
              />
              <div className="flex flex-col sm:flex-row gap-2 pt-1">
                <div className="relative flex-1">
                  <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-2.5" />
                  <input
                    type="text"
                    value={rosterSearch}
                    onChange={(e) => setRosterSearch(e.target.value)}
                    placeholder="Quick find student in batch..."
                    className="w-full pl-8 pr-3 py-1.5 border border-slate-200 rounded-xl text-xs bg-slate-50 focus:bg-white outline-none"
                  />
                </div>
                <div className="inline-flex bg-slate-100 p-1 rounded-xl self-start">
                  {(
                    [
                      ['all', `All (${roster.length})`],
                      ['absent', `Absent (${absentCount})`],
                      ['present', `Present (${presentCount})`]
                    ] as const
                  ).map(([k, lbl]) => (
                    <button
                      key={k}
                      type="button"
                      onClick={() => setRosterFilter(k)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold ${
                        rosterFilter === k ? 'bg-white text-blue-900 shadow-sm' : 'text-slate-600'
                      }`}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          <div className="bg-blue-50 border border-blue-200 rounded-xl px-4 py-2.5 text-xs text-blue-900 flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-2">
              <Clock className="h-4 w-4 text-blue-600 shrink-0" />
              <span>
                10-minute grace window: correcting an absentee back to Present within 10 mins
                cancels the parent WhatsApp alert automatically.
              </span>
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
            {loading ? (
              <div className="p-10 text-center text-sm text-slate-500">Loading batch roster...</div>
            ) : roster.length === 0 ? (
              <div className="p-10 text-center text-sm text-slate-500">
                No active students enrolled in this batch.
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {roster
                  .filter((st) => {
                    if (rosterFilter === 'absent' && st.status !== 'absent') return false;
                    if (rosterFilter === 'present' && st.status !== 'present') return false;
                    if (rosterSearch.trim()) {
                      const q = rosterSearch.toLowerCase();
                      return (
                        st.name.toLowerCase().includes(q) ||
                        st.studentCode.toLowerCase().includes(q)
                      );
                    }
                    return true;
                  })
                  .map((student) => {
                  const isAbsent = student.status === 'absent';
                  return (
                    <div
                      key={student.id}
                      onClick={() => togglePresentAbsent(student.id)}
                      className={`p-3.5 flex items-center justify-between gap-3 cursor-pointer select-none transition-colors ${
                        isAbsent ? 'bg-red-50/70' : 'hover:bg-slate-50'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="font-semibold text-sm text-slate-900">{student.name}</div>
                        <div className="text-[11px] text-slate-500">
                          {student.studentCode} {student.classGrade ? `• ${student.classGrade}` : ''}
                        </div>
                      </div>

                      <div
                        className="flex items-center gap-1.5 shrink-0"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {(['present', 'absent', 'late', 'leave'] as AttendanceStatus[]).map((st) => (
                          <button
                            key={st}
                            type="button"
                            onClick={() => setStudentStatus(student.id, st)}
                            className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold uppercase border ${
                              student.status === st
                                ? st === 'present'
                                  ? 'bg-emerald-600 text-white border-emerald-600'
                                  : st === 'absent'
                                  ? 'bg-red-600 text-white border-red-600'
                                  : 'bg-amber-500 text-white border-amber-500'
                                : 'bg-white text-slate-500 border-slate-200'
                            }`}
                          >
                            {st === 'present' ? 'P' : st === 'absent' ? 'A' : st}
                          </button>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {roster.length > 0 && (
            <button
              onClick={handleSubmit}
              disabled={submitting}
              className="w-full sm:w-auto px-6 py-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-sm inline-flex items-center justify-center gap-2 shadow-md disabled:opacity-50"
            >
              <Save className="h-4 w-4" />
              {submitting ? 'Submitting...' : `Submit Attendance (${presentCount}P / ${absentCount}A)`}
            </button>
          )}
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-x-auto">
          {loading || !registerData ? (
            <div className="p-10 text-center text-sm text-slate-500">Loading register...</div>
          ) : (
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="p-3 sticky left-0 bg-slate-50 min-w-[160px]">Student</th>
                  <th className="p-3 text-center">%</th>
                  {registerData.dates.map((d) => (
                    <th key={d} className="p-1.5 text-center font-mono text-[10px]">
                      {d.slice(8)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {registerData.rows.map((r) => (
                  <tr key={r.student.id}>
                    <td className="p-3 sticky left-0 bg-white font-semibold text-slate-900 border-r border-slate-100">
                      {r.student.name}
                    </td>
                    <td className="p-2 text-center font-bold text-blue-700">{r.percentage}%</td>
                    {registerData.dates.map((d) => {
                      const st = r.statuses[d];
                      return (
                        <td key={d} className="p-1 text-center">
                          {st ? (
                            <span
                              className={`inline-block w-5 h-5 leading-5 rounded text-[10px] font-bold ${
                                st === 'present'
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : st === 'absent'
                                  ? 'bg-red-100 text-red-700'
                                  : 'bg-amber-100 text-amber-800'
                              }`}
                            >
                              {st[0].toUpperCase()}
                            </span>
                          ) : (
                            <span className="text-slate-300">-</span>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}
    </div>
  );
}
