import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  CalendarCheck,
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
    return <div className="py-12 text-center text-slate-500 text-sm">Loading dashboard...</div>;
  }

  // TEACHER HOME SCREEN
  if (user?.role === 'teacher' && teacherData) {
    return (
      <div className="space-y-5">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-xl font-bold text-slate-900">Today&apos;s Batches</h1>
            <p className="text-xs text-slate-500">
              {teacherData.date} • Tap a batch to mark attendance in under 60 seconds
            </p>
          </div>
        </div>

        <div className="grid gap-3 md:grid-cols-2">
          {teacherData.batches.length === 0 ? (
            <div className="bg-white rounded-xl border border-slate-200 p-6 text-center text-sm text-slate-500">
              No batches assigned to your account yet.
            </div>
          ) : (
            teacherData.batches.map((b) => (
              <div
                key={b.id}
                className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm flex flex-col justify-between gap-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="font-bold text-slate-900 text-base">{b.name}</div>
                    <div className="text-xs text-slate-500">
                      {b.subject} {b.room ? `• ${b.room}` : ''}
                    </div>
                    <div className="mt-2 inline-flex items-center gap-1.5 text-xs font-medium text-blue-700 bg-blue-50 px-2.5 py-1 rounded-full">
                      <Clock className="h-3.5 w-3.5" />
                      {b.startTime} – {b.endTime}
                    </div>
                  </div>
                  <span
                    className={`px-2.5 py-1 rounded-full text-xs font-semibold ${
                      b.attendanceMarkedToday
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-amber-100 text-amber-800'
                    }`}
                  >
                    {b.attendanceMarkedToday ? 'Marked' : 'Pending'}
                  </span>
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                  <div className="text-xs text-slate-600">
                    {b.studentCount} students
                    {b.attendanceMarkedToday &&
                      ` • ${b.presentCount} Present, ${b.absentCount} Absent`}
                  </div>
                  <button
                    onClick={() => navigate(`/attendance?batchId=${b.id}`)}
                    className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold"
                  >
                    {b.attendanceMarkedToday ? 'Edit Attendance' : 'Mark Attendance'}
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    );
  }

  if (!ownerData) return null;

  const { cards, unmarkedBatchesToday, topDefaulters, recentPayments } = ownerData;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl md:text-2xl font-bold text-slate-900">Institute Money & Ops</h1>
          <p className="text-xs text-slate-500">
            Live fees recovery, today&apos;s attendance compliance & WhatsApp spend
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            to="/students?admit=1"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold shadow-sm"
          >
            <UserPlus className="h-4 w-4" />
            Admit Student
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

      {/* Hero Money Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-3 gap-3 md:gap-4">
        <div className="bg-gradient-to-br from-blue-900 to-blue-800 text-white rounded-2xl p-4 shadow-sm">
          <div className="flex items-center justify-between text-blue-200 text-xs font-medium">
            <span>Collected This Month</span>
            <TrendingUp className="h-4 w-4" />
          </div>
          <div className="text-2xl font-bold mt-2">{formatInr(cards.feesCollectedThisMonth)}</div>
          <div className="text-[11px] text-blue-200 mt-1">
            Today: {formatInr(cards.feesCollectedToday)}
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
          <div className="flex items-center justify-between text-slate-500 text-xs font-medium">
            <span>Overdue Amount</span>
            <AlertCircle className="h-4 w-4 text-red-500" />
          </div>
          <div className="text-2xl font-bold text-red-600 mt-2">{formatInr(cards.overdueAmount)}</div>
          <div className="text-[11px] text-slate-500 mt-1">
            Total Pending: {formatInr(cards.pendingDues)}
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
          <div className="flex items-center justify-between text-slate-500 text-xs font-medium">
            <span>Active Students</span>
            <Users className="h-4 w-4 text-blue-600" />
          </div>
          <div className="text-2xl font-bold text-slate-900 mt-2">{cards.totalActiveStudents}</div>
          <div className="text-[11px] text-slate-500 mt-1">
            {cards.batchesRunToday}/{cards.totalBatches} batches marked today
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
          <div className="flex items-center justify-between text-slate-500 text-xs font-medium">
            <span>Today&apos;s Attendance</span>
            <CalendarCheck className="h-4 w-4 text-emerald-600" />
          </div>
          <div className="text-2xl font-bold text-slate-900 mt-2">{cards.todayAttendancePct}%</div>
          <div className="text-[11px] text-slate-500 mt-1">
            {cards.studentsPresentToday} present • {cards.studentsAbsentToday} absent
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm col-span-2 lg:col-span-2">
          <div className="flex items-center justify-between text-slate-500 text-xs font-medium">
            <span>WhatsApp Messaging Spend (This Month)</span>
            <MessageCircle className="h-4 w-4 text-emerald-600" />
          </div>
          <div className="flex items-baseline gap-3 mt-2">
            <div className="text-2xl font-bold text-slate-900">
              Rs {cards.whatsappSpendThisMonth.toFixed(2)}
            </div>
            <div className="text-xs text-slate-500">
              {cards.whatsappMessagesThisMonth} utility messages delivered/sent
            </div>
          </div>
          <div className="mt-1">
            <Link to="/whatsapp" className="text-xs font-semibold text-blue-600 hover:underline">
              View delivery log & templates →
            </Link>
          </div>
        </div>
      </div>

      {/* Main Two-Column Grid */}
      <div className="grid lg:grid-cols-3 gap-6">
        {/* Top Defaulters (2 cols) */}
        <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <div>
              <h2 className="font-bold text-slate-900 text-base">Top Fee Defaulters</h2>
              <p className="text-xs text-slate-500">One-tap WhatsApp reminder or instant collection</p>
            </div>
            <Link to="/fees" className="text-xs font-semibold text-blue-600 hover:underline">
              All Dues →
            </Link>
          </div>

          <div className="divide-y divide-slate-100">
            {topDefaulters.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">
                Zero pending dues! All student fees are up to date.
              </div>
            ) : (
              topDefaulters.map((d) => (
                <div
                  key={d.studentId}
                  className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50"
                >
                  <div className="min-w-0">
                    <Link
                      to={`/students/${d.studentId}`}
                      className="font-semibold text-slate-900 hover:text-blue-700 text-sm"
                    >
                      {d.name}{' '}
                      <span className="text-xs font-normal text-slate-400">({d.studentCode})</span>
                    </Link>
                    <div className="text-xs text-slate-500 mt-0.5">
                      Parent: {d.parentPhone} • Oldest due: {d.oldestDueDate}
                      {!d.whatsappOptIn && (
                        <span className="ml-2 text-amber-700 font-medium">(No WhatsApp opt-in)</span>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <div className="text-right mr-2">
                      <div className="text-sm font-bold text-red-600">
                        {formatInr(d.overdueAmount > 0 ? d.overdueAmount : d.pendingAmount)}
                      </div>
                      <div className="text-[11px] text-slate-400">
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
              ))
            )}
          </div>
        </div>

        {/* Right Column: Attendance Compliance + Recent Receipts */}
        <div className="space-y-6">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200">
              <h2 className="font-bold text-slate-900 text-base">Unmarked Attendance Today</h2>
              <p className="text-xs text-slate-500">Attendance compliance check across teachers</p>
            </div>
            <div className="divide-y divide-slate-100">
              {unmarkedBatchesToday.length === 0 ? (
                <div className="p-5 text-xs text-emerald-700 bg-emerald-50/50 font-medium">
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
            <div className="px-5 py-4 border-b border-slate-200">
              <h2 className="font-bold text-slate-900 text-base">Recent Receipts</h2>
            </div>
            <div className="divide-y divide-slate-100">
              {recentPayments.map((p) => (
                <button
                  key={p.id}
                  onClick={() => setReceiptPaymentId(p.id)}
                  className="w-full text-left p-3.5 hover:bg-slate-50 flex items-center justify-between gap-2"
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
