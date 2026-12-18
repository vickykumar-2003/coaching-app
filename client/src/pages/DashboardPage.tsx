import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  CalendarCheck,
  CheckCircle2,
  Clock,
  Download,
  IndianRupee,
  MessageCircle,
  Send,
  TrendingUp,
  UserPlus,
  Users
} from 'lucide-react';
import { formatInr } from '../shared/constants';
import { apiRequest, downloadAuthorizedFile } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { CollectPaymentModal } from '../components/CollectPaymentModal';
import { ReceiptModal } from '../components/ReceiptModal';
import { DonutChart, RadialGauge, StackedProgressBar } from '../components/Charts';

interface OwnerDashboardData {
  cards: {
    totalActiveStudents: number;
    feesCollectedToday: number;
    feesCollectedThisMonth: number;
    pendingDues: number;
    overdueAmount: number;
    todayAttendancePct: number;
    studentsPresentToday: number;
    studentsAbsentToday: number;
    batchesRunToday: number;
    totalBatches: number;
    whatsappSpendThisMonth: number;
    whatsappMessagesThisMonth: number;
  };
  unmarkedBatchesToday: Array<{
    id: string;
    name: string;
    subject: string;
    startTime: string;
    teacherName: string;
    studentCount: number;
  }>;
  topDefaulters: Array<{
    studentId: string;
    studentCode: string;
    name: string;
    parentPhone: string;
    whatsappOptIn: boolean;
    pendingAmount: number;
    overdueAmount: number;
    oldestDueDate: string;
  }>;
  recentPayments: Array<{
    id: string;
    receiptNo: string;
    amount: number;
    method: string;
    paidAt: string;
    student: { id: string; name: string; studentCode: string };
  }>;
}

interface TeacherDashboardData {
  date: string;
  batches: Array<{
    id: string;
    name: string;
    subject: string;
    startTime: string;
    endTime: string;
    room: string | null;
    studentCount: number;
    attendanceMarkedToday: boolean;
    presentCount: number;
    absentCount: number;
  }>;
}

export function DashboardPage() {
  const { user, planInfo } = useAuth();
  const navigate = useNavigate();

  const [ownerData, setOwnerData] = useState<OwnerDashboardData | null>(null);
  const [teacherData, setTeacherData] = useState<TeacherDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [defaulterFilter, setDefaulterFilter] = useState<'all' | 'overdue' | 'wa_ready'>('all');
  const [banner, setBanner] = useState<{
    type: 'success' | 'error';
    text: string;
    waMeUrl?: string;
  } | null>(null);
  const [sendingId, setSendingId] = useState<string | null>(null);
  const [collectTarget, setCollectTarget] = useState<{
    id: string;
    name: string;
    studentCode: string;
    whatsappOptIn: boolean;
    pendingAmount: number;
  } | null>(null);
  const [receiptPaymentId, setReceiptPaymentId] = useState<string | null>(null);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    try {
      if (user?.role === 'teacher') {
        const res = await apiRequest<TeacherDashboardData>('/api/v1/dashboard/teacher');
        setTeacherData(res);
      } else {
        const res = await apiRequest<OwnerDashboardData>('/api/v1/dashboard/owner');
        setOwnerData(res);
      }
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to load dashboard'
      });
    } finally {
      setLoading(false);
    }
  }, [user?.role]);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  const handleSendReminder = async (studentId: string, name: string) => {
    setSendingId(studentId);
    setBanner(null);
    try {
      const res = await apiRequest<{ waMeUrl?: string; mode?: string }>(
        '/api/v1/whatsapp/send-reminder',
        {
          method: 'POST',
          body: JSON.stringify({ studentId })
        }
      );
      if (res.waMeUrl && res.mode !== 'meta_cloud') {
        window.open(res.waMeUrl, '_blank', 'noopener,noreferrer');
      }
      setBanner({
        type: 'success',
        text: `WhatsApp fee reminder ready for ${name}!`,
        waMeUrl: res.waMeUrl
      });
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to send reminder'
      });
    } finally {
      setSendingId(null);
    }
  };

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="h-24 bg-slate-200/70 rounded-2xl animate-pulse" />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-28 bg-slate-200/70 rounded-2xl animate-pulse" />
          ))}
        </div>
      </div>
    );
  }

  // TEACHER HOME SCREEN
  if (user?.role === 'teacher' && teacherData) {
    const markedCount = teacherData.batches.filter((b) => b.attendanceMarkedToday).length;
    const totalBatches = teacherData.batches.length;
    const completionPct = totalBatches > 0 ? Math.round((markedCount / totalBatches) * 100) : 0;

    return (
      <div className="space-y-6">
        <div className="bg-gradient-to-r from-blue-950 via-blue-900 to-indigo-900 text-white rounded-3xl p-5 md:p-6 shadow-md flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="text-xs font-semibold text-blue-200 uppercase tracking-wider">
              {teacherData.date}
            </div>
            <h1 className="text-xl md:text-2xl font-bold mt-1">
              Welcome, {user.name.split(' ')[0]}
            </h1>
            <p className="text-xs text-blue-200 mt-1">
              Tap any batch below to mark attendance in under 60 seconds
            </p>
          </div>

          <div className="bg-white/10 border border-white/15 rounded-2xl p-3.5 min-w-[210px]">
            <div className="flex items-center justify-between text-xs font-semibold mb-2">
              <span>Today&apos;s Progress</span>
              <span>
                {markedCount} / {totalBatches} Batches ({completionPct}%)
              </span>
            </div>
            <div className="h-2 bg-white/20 rounded-full overflow-hidden">
              <div
                className="h-full bg-emerald-400 rounded-full transition-all duration-500"
                style={{ width: `${completionPct}%` }}
              />
            </div>
          </div>
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          {teacherData.batches.length === 0 ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-sm text-slate-500">
              No batches assigned to your account yet. Ask your institute owner to assign a batch.
            </div>
          ) : (
            teacherData.batches.map((b) => {
              const totalMarked = b.presentCount + b.absentCount;
              return (
                <div
                  key={b.id}
                  className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm hover:shadow-md transition-all flex flex-col justify-between gap-4"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="font-bold text-slate-900 text-base">{b.name}</div>
                      <div className="text-xs text-slate-500 mt-0.5">
                        {b.subject} {b.room ? `• ${b.room}` : ''}
                      </div>
                      <div className="mt-2.5 inline-flex items-center gap-1.5 text-xs font-semibold text-blue-700 bg-blue-50 px-2.5 py-1 rounded-full">
                        <Clock className="h-3.5 w-3.5" />
                        {b.startTime} – {b.endTime}
                      </div>
                    </div>
                    <span
                      className={`px-3 py-1 rounded-full text-xs font-bold inline-flex items-center gap-1 ${
                        b.attendanceMarkedToday
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-amber-100 text-amber-800'
                      }`}
                    >
                      {b.attendanceMarkedToday && <CheckCircle2 className="h-3.5 w-3.5" />}
                      {b.attendanceMarkedToday ? 'Marked' : 'Pending'}
                    </span>
                  </div>

                  {b.attendanceMarkedToday && totalMarked > 0 && (
                    <div className="space-y-1.5">
                      <StackedProgressBar
                        segments={[
                          { label: 'Present', value: b.presentCount, color: '#10b981' },
                          { label: 'Absent', value: b.absentCount, color: '#ef4444' }
                        ]}
                      />
                      <div className="flex justify-between text-[11px] font-medium text-slate-500">
                        <span className="text-emerald-700">{b.presentCount} Present</span>
                        <span className="text-rose-600">{b.absentCount} Absent</span>
                      </div>
                    </div>
                  )}

                  <div className="flex items-center justify-between pt-3 border-t border-slate-100">
                    <div className="text-xs font-medium text-slate-600">
                      {b.studentCount} enrolled students
                    </div>
                    <button
                      onClick={() => navigate(`/attendance?batchId=${b.id}`)}
                      className={`px-4 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
                        b.attendanceMarkedToday
                          ? 'bg-slate-100 hover:bg-slate-200 text-slate-800'
                          : 'bg-blue-600 hover:bg-blue-700 text-white shadow-sm'
                      }`}
                    >
                      {b.attendanceMarkedToday ? 'Edit Roster' : 'Mark Attendance'}
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    );
  }

  if (!ownerData) return null;

  const { cards, unmarkedBatchesToday, topDefaulters, recentPayments } = ownerData;
  const upcomingPending = Math.max(0, cards.pendingDues - cards.overdueAmount);
  const totalFeePool = cards.feesCollectedThisMonth + cards.pendingDues;
  const recoveryPct =
    totalFeePool > 0 ? Math.round((cards.feesCollectedThisMonth / totalFeePool) * 100) : 100;
  const batchCompliancePct =
    cards.totalBatches > 0 ? Math.round((cards.batchesRunToday / cards.totalBatches) * 100) : 100;

  const filteredDefaulters = topDefaulters.filter((d) => {
    if (defaulterFilter === 'overdue') return d.overdueAmount > 0;
    if (defaulterFilter === 'wa_ready') return d.whatsappOptIn;
    return true;
  });
  const maxDefaulterPending = Math.max(
    1,
    ...topDefaulters.map((d) => Math.max(d.pendingAmount, d.overdueAmount))
  );

  return (
    <div className="space-y-6">
      {/* Header Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl md:text-2xl font-bold text-slate-900">Institute Money & Ops</h1>
          <p className="text-xs text-slate-500">
            Interactive fees recovery breakdown, attendance compliance & WhatsApp pulse
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            to="/students?admit=1"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold shadow-sm transition-colors"
          >
            <UserPlus className="h-4 w-4" />
            Admit Student
          </Link>
          <Link
            to="/attendance"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-semibold"
          >
            <CalendarCheck className="h-4 w-4 text-emerald-600" />
            Attendance
          </Link>
          {user?.role === 'owner' && planInfo?.excelExports && (
            <button
              onClick={() =>
                void downloadAuthorizedFile('/api/v1/dashboard/exports/dues.xlsx', 'dues-report.xlsx')
              }
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-semibold"
            >
              <Download className="h-4 w-4" />
              Dues Excel
            </button>
          )}
        </div>
      </div>

      {banner && (
        <div
          className={`rounded-xl p-3 text-xs font-medium border flex items-center justify-between gap-2 flex-wrap ${
            banner.type === 'success'
              ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
              : 'bg-red-50 text-red-700 border-red-200'
          }`}
        >
          <span>{banner.text}</span>
          {banner.waMeUrl && (
            <a
              href={banner.waMeUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="px-3 py-1 rounded-lg bg-emerald-600 text-white font-semibold hover:bg-emerald-700"
            >
              Open in WhatsApp (Free) →
            </a>
          )}
        </div>
      )}

      {/* Top KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 md:gap-4">
        <div className="bg-gradient-to-br from-blue-900 via-blue-800 to-indigo-900 text-white rounded-2xl p-4 shadow-sm">
          <div className="flex items-center justify-between text-blue-200 text-xs font-medium">
            <span>Collected This Month</span>
            <TrendingUp className="h-4 w-4" />
          </div>
          <div className="text-2xl font-extrabold mt-2">{formatInr(cards.feesCollectedThisMonth)}</div>
          <div className="text-[11px] text-blue-200 mt-1">
            Today: <strong className="text-white">{formatInr(cards.feesCollectedToday)}</strong>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
          <div className="flex items-center justify-between text-slate-500 text-xs font-medium">
            <span>Overdue Amount</span>
            <AlertCircle className="h-4 w-4 text-rose-500" />
          </div>
          <div className="text-2xl font-extrabold text-rose-600 mt-2">
            {formatInr(cards.overdueAmount)}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            Total Pending: <strong className="text-slate-700">{formatInr(cards.pendingDues)}</strong>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
          <div className="flex items-center justify-between text-slate-500 text-xs font-medium">
            <span>Active Students</span>
            <Users className="h-4 w-4 text-blue-600" />
          </div>
          <div className="text-2xl font-extrabold text-slate-900 mt-2">
            {cards.totalActiveStudents}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            {cards.batchesRunToday}/{cards.totalBatches} batches marked today
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
          <div className="flex items-center justify-between text-slate-500 text-xs font-medium">
            <span>WhatsApp Spend (Month)</span>
            <MessageCircle className="h-4 w-4 text-emerald-600" />
          </div>
          <div className="text-2xl font-extrabold text-slate-900 mt-2">
            Rs {cards.whatsappSpendThisMonth.toFixed(2)}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            {cards.whatsappMessagesThisMonth} utility msgs •{' '}
            <Link to="/whatsapp" className="text-blue-600 font-semibold hover:underline">
              Log →
            </Link>
          </div>
        </div>
      </div>

      {/* Interactive Visualizations Row */}
      <div className="grid lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-bold text-slate-900 text-sm">Fees Recovery Breakdown</h2>
              <p className="text-xs text-slate-500">Hover segments to inspect live fee health</p>
            </div>
            <Link to="/fees" className="text-xs font-semibold text-blue-600 hover:underline">
              Manage Dues →
            </Link>
          </div>

          <DonutChart
            centerLabel="Recovered"
            centerValue={`${recoveryPct}%`}
            segments={[
              {
                label: 'Collected (Month)',
                value: cards.feesCollectedThisMonth,
                color: '#10b981',
                formattedValue: formatInr(cards.feesCollectedThisMonth)
              },
              {
                label: 'Upcoming Pending',
                value: upcomingPending,
                color: '#f59e0b',
                formattedValue: formatInr(upcomingPending)
              },
              {
                label: 'Overdue Now',
                value: cards.overdueAmount,
                color: '#ef4444',
                formattedValue: formatInr(cards.overdueAmount)
              }
            ]}
          />
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm flex flex-col justify-between gap-4">
          <div>
            <h2 className="font-bold text-slate-900 text-sm">Today&apos;s Attendance & Compliance</h2>
            <p className="text-xs text-slate-500">
              Live student presence and teacher attendance marking progress
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
            <RadialGauge
              percentage={cards.todayAttendancePct}
              label="Student Attendance"
              sublabel={`${cards.studentsPresentToday} Present • ${cards.studentsAbsentToday} Absent`}
              color={cards.todayAttendancePct >= 75 ? '#10b981' : '#f59e0b'}
            />
            <RadialGauge
              percentage={batchCompliancePct}
              label="Batch Compliance"
              sublabel={`${cards.batchesRunToday} of ${cards.totalBatches} batches marked`}
              color="#2563eb"
            />
          </div>

          <div className="space-y-1.5 pt-2 border-t border-slate-100">
            <div className="flex justify-between text-[11px] font-semibold text-slate-600">
              <span>Today&apos;s Roster Ratio</span>
              <span>
                {cards.studentsPresentToday + cards.studentsAbsentToday > 0
                  ? `${cards.studentsPresentToday}P / ${cards.studentsAbsentToday}A`
                  : 'No attendance marked yet'}
              </span>
            </div>
            <StackedProgressBar
              segments={[
                { label: 'Present', value: cards.studentsPresentToday, color: '#10b981' },
                { label: 'Absent', value: cards.studentsAbsentToday, color: '#ef4444' }
              ]}
            />
          </div>
        </div>
      </div>

      {/* Main Two-Column Grid */}
      <div className="grid lg:grid-cols-3 gap-6">
        {/* Top Defaulters (2 cols) */}
        <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h2 className="font-bold text-slate-900 text-base">Top Fee Defaulters</h2>
              <p className="text-xs text-slate-500">1-click free WhatsApp reminder or instant collection</p>
            </div>
            <div className="inline-flex bg-slate-100 p-1 rounded-xl self-start">
              {(
                [
                  ['all', 'All'],
                  ['overdue', 'Overdue'],
                  ['wa_ready', 'WA Opt-In']
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  onClick={() => setDefaulterFilter(key)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-all ${
                    defaulterFilter === key
                      ? 'bg-white text-blue-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="divide-y divide-slate-100">
            {filteredDefaulters.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">
                No students match this filter.
              </div>
            ) : (
              filteredDefaulters.map((d) => {
                const displayAmt = d.overdueAmount > 0 ? d.overdueAmount : d.pendingAmount;
                const barWidth = Math.max(8, Math.round((displayAmt / maxDefaulterPending) * 100));
                return (
                  <div
                    key={d.studentId}
                    className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/80 transition-colors"
                  >
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex items-center gap-2 flex-wrap">
                        <Link
                          to={`/students/${d.studentId}`}
                          className="font-semibold text-slate-900 hover:text-blue-700 text-sm"
                        >
                          {d.name}
                        </Link>
                        <span className="text-[11px] font-mono bg-slate-100 text-slate-500 px-1.5 py-0.5 rounded">
                          {d.studentCode}
                        </span>
                        {!d.whatsappOptIn && (
                          <span className="text-[10px] bg-amber-100 text-amber-800 px-2 py-0.5 rounded-full font-semibold">
                            No WA Opt-in
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-slate-500">
                        Parent: {d.parentPhone} • Oldest due: {d.oldestDueDate}
                      </div>
                      <div className="h-1.5 w-full max-w-xs bg-slate-100 rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full ${
                            d.overdueAmount > 0 ? 'bg-rose-500' : 'bg-amber-500'
                          }`}
                          style={{ width: `${barWidth}%` }}
                        />
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <div className="text-right mr-2">
                        <div
                          className={`text-sm font-bold ${
                            d.overdueAmount > 0 ? 'text-rose-600' : 'text-amber-700'
                          }`}
                        >
                          {formatInr(displayAmt)}
                        </div>
                        <div className="text-[10px] uppercase font-semibold text-slate-400">
                          {d.overdueAmount > 0 ? 'Overdue' : 'Pending'}
                        </div>
                      </div>
                      <button
                        onClick={() => void handleSendReminder(d.studentId, d.name)}
                        disabled={sendingId === d.studentId}
                        title={
                          d.whatsappOptIn
                            ? 'Send WhatsApp fee reminder now'
                            : 'Blocked: parent has not opted in'
                        }
                        className="px-3 py-1.5 rounded-lg bg-emerald-50 text-emerald-700 hover:bg-emerald-100 border border-emerald-200 text-xs font-semibold inline-flex items-center gap-1 disabled:opacity-50"
                      >
                        <Send className="h-3.5 w-3.5" />
                        {sendingId === d.studentId ? '...' : 'Remind'}
                      </button>
                      <button
                        onClick={() =>
                          setCollectTarget({
                            id: d.studentId,
                            name: d.name,
                            studentCode: d.studentCode,
                            whatsappOptIn: d.whatsappOptIn,
                            pendingAmount: d.pendingAmount
                          })
                        }
                        className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-1"
                      >
                        <IndianRupee className="h-3.5 w-3.5" />
                        Collect
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Right Column: Attendance Compliance + Recent Receipts */}
        <div className="space-y-6">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h2 className="font-bold text-slate-900 text-base">Unmarked Today</h2>
                <p className="text-xs text-slate-500">Attendance compliance tracker</p>
              </div>
              <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-700">
                {unmarkedBatchesToday.length}
              </span>
            </div>
            <div className="divide-y divide-slate-100">
              {unmarkedBatchesToday.length === 0 ? (
                <div className="p-5 text-xs text-emerald-700 bg-emerald-50/50 font-medium flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  All active batches have marked attendance today!
                </div>
              ) : (
                unmarkedBatchesToday.map((b) => (
                  <div key={b.id} className="p-4 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-semibold text-sm text-slate-900 truncate">{b.name}</div>
                      <div className="text-xs text-slate-500">
                        {b.startTime} • {b.teacherName} ({b.studentCount} students)
                      </div>
                    </div>
                    <button
                      onClick={() => navigate(`/attendance?batchId=${b.id}`)}
                      className="px-2.5 py-1.5 rounded-lg bg-amber-50 text-amber-800 border border-amber-200 text-xs font-semibold shrink-0 hover:bg-amber-100"
                    >
                      Mark
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="font-bold text-slate-900 text-base">Recent Receipts</h2>
              <Link to="/fees" className="text-xs font-semibold text-blue-600 hover:underline">
                View All
              </Link>
            </div>
            <div className="divide-y divide-slate-100">
              {recentPayments.map((p) => (
                <button
                  key={p.id}
                  onClick={() => setReceiptPaymentId(p.id)}
                  className="w-full text-left p-3.5 hover:bg-slate-50 flex items-center justify-between gap-2 transition-colors"
                >
                  <div>
                    <div className="text-xs font-bold text-blue-900">{p.receiptNo}</div>
                    <div className="text-xs text-slate-600">{p.student.name}</div>
                  </div>
                  <div className="text-right">
                    <div className="text-sm font-bold text-emerald-700">{formatInr(p.amount)}</div>
                    <div className="text-[10px] text-slate-400 uppercase">{p.method}</div>
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {collectTarget && (
        <CollectPaymentModal
          student={collectTarget}
          pendingAmount={collectTarget.pendingAmount}
          onClose={() => setCollectTarget(null)}
          onSuccess={(paymentId) => {
            setCollectTarget(null);
            setReceiptPaymentId(paymentId);
            void loadDashboard();
          }}
        />
      )}

      {receiptPaymentId && (
        <ReceiptModal paymentId={receiptPaymentId} onClose={() => setReceiptPaymentId(null)} />
      )}
    </div>
  );
}
