import React, { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  IndianRupee,
  MessageCircle,
  Plus,
  Receipt,
  Send,
  UserX
} from 'lucide-react';
import { formatInr } from '../shared/constants';
import { apiRequest } from '../lib/api';
import { CollectPaymentModal } from '../components/CollectPaymentModal';
import { ReceiptModal } from '../components/ReceiptModal';
import { StackedProgressBar } from '../components/Charts';

interface StudentDetailResponse {
  student: {
    id: string;
    studentCode: string;
    name: string;
    parentName: string | null;
    parentPhone: string;
    whatsappOptIn: boolean;
    classGrade: string | null;
    admissionDate: string;
    notes: string | null;
    status: string;
    batches: Array<{ id: string; name: string; subject: string }>;
  };
  ledger: {
    plans: Array<{
      id: string;
      title: string;
      totalAmount: number;
      installments: number;
      frequency: string;
      isActive: boolean;
    }>;
    dues: Array<{
      id: string;
      installmentNo: number;
      dueDate: string;
      amount: number;
      paidAmount: number;
      status: string;
    }>;
    payments: Array<{
      id: string;
      receiptNo: string;
      amount: number;
      method: string;
      reference: string | null;
      paidAt: string;
      collector?: { name: string } | null;
    }>;
    summary: {
      totalFees: number;
      totalPaid: number;
      totalPending: number;
      totalOverdue: number;
    };
  };
  recentAttendance: Array<{
    id: string;
    date: string;
    status: string;
    batch: { name: string };
  }>;
  recentMessages: Array<{
    id: string;
    template: string;
    body: string;
    status: string;
    failureReason: string | null;
    createdAt: string;
  }>;
}

export function StudentDetailPage() {
  const { id } = useParams<{ id: string }>();
  const [data, setData] = useState<StudentDetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [banner, setBanner] = useState<{
    type: 'success' | 'error';
    text: string;
    waMeUrl?: string;
  } | null>(null);
  const [collectDueId, setCollectDueId] = useState<string | null | undefined>(undefined);
  const [receiptId, setReceiptId] = useState<string | null>(null);
  const [showPlanModal, setShowPlanModal] = useState(false);

  const load = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    try {
      const res = await apiRequest<StudentDetailResponse>(`/api/v1/students/${id}`);
      setData(res);
    } catch (err) {
      setBanner({ type: 'error', text: err instanceof Error ? err.message : 'Failed to load' });
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleToggleOptIn = async () => {
    if (!data) return;
    await apiRequest(`/api/v1/students/${data.student.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ whatsappOptIn: !data.student.whatsappOptIn })
    });
    void load();
  };

  const handleToggleStatus = async () => {
    if (!data) return;
    const nextStatus = data.student.status === 'active' ? 'inactive' : 'active';
    await apiRequest(`/api/v1/students/${data.student.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status: nextStatus })
    });
    void load();
  };

  const handleSendReminder = async () => {
    if (!data) return;
    setBanner(null);
    try {
      const res = await apiRequest<{ waMeUrl?: string; mode?: string }>(
        '/api/v1/whatsapp/send-reminder',
        {
          method: 'POST',
          body: JSON.stringify({ studentId: data.student.id })
        }
      );
      if (res.waMeUrl && res.mode !== 'meta_cloud') {
        window.open(res.waMeUrl, '_blank', 'noopener,noreferrer');
      }
      setBanner({
        type: 'success',
        text: 'Fee reminder ready for WhatsApp!',
        waMeUrl: res.waMeUrl
      });
      void load();
    } catch (err) {
      setBanner({ type: 'error', text: err instanceof Error ? err.message : 'Reminder blocked' });
    }
  };

  if (loading) return <div className="py-12 text-center text-sm text-slate-500">Loading profile...</div>;
  if (!data) return <div className="py-12 text-center text-sm text-red-600">Student not found</div>;

  const { student, ledger, recentAttendance, recentMessages } = data;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-3">
          <Link to="/students" className="p-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50">
            <ArrowLeft className="h-4 w-4 text-slate-700" />
          </Link>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl font-bold text-slate-900">{student.name}</h1>
              <span className="text-xs font-mono bg-slate-200 text-slate-700 px-2 py-0.5 rounded">
                {student.studentCode}
              </span>
              {student.status === 'inactive' && (
                <span className="text-xs font-bold bg-red-100 text-red-700 px-2 py-0.5 rounded-full">
                  INACTIVE
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500">
              Parent: {student.parentName || '-'} ({student.parentPhone}) •{' '}
              {student.batches.map((b) => b.name).join(', ') || 'No batches'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => void handleToggleOptIn()}
            className={`px-3 py-1.5 rounded-xl text-xs font-semibold border ${
              student.whatsappOptIn
                ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                : 'bg-amber-50 text-amber-800 border-amber-200'
            }`}
          >
            {student.whatsappOptIn ? 'WA Opt-In: YES' : 'WA Opt-In: NO (Click to enable)'}
          </button>
          <button
            onClick={() => void handleToggleStatus()}
            className="px-3 py-1.5 rounded-xl text-xs font-semibold border border-slate-300 bg-white text-slate-700 inline-flex items-center gap-1"
          >
            <UserX className="h-3.5 w-3.5" />
            {student.status === 'active' ? 'Deactivate' : 'Reactivate'}
          </button>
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

      {/* Ledger Summary Cards */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-4">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="p-3 rounded-xl bg-slate-50">
            <div className="text-xs text-slate-500">Total Fee Plan</div>
            <div className="text-lg font-bold text-slate-900 mt-1">{formatInr(ledger.summary.totalFees)}</div>
          </div>
          <div className="p-3 rounded-xl bg-emerald-50/70">
            <div className="text-xs text-emerald-700">Total Paid</div>
            <div className="text-lg font-bold text-emerald-700 mt-1">{formatInr(ledger.summary.totalPaid)}</div>
          </div>
          <div className="p-3 rounded-xl bg-amber-50/70">
            <div className="text-xs text-amber-800">Pending Balance</div>
            <div className="text-lg font-bold text-amber-700 mt-1">{formatInr(ledger.summary.totalPending)}</div>
          </div>
          <div className="p-3 rounded-xl bg-rose-50/70">
            <div className="text-xs text-rose-700">Overdue Now</div>
            <div className="text-lg font-bold text-rose-600 mt-1">{formatInr(ledger.summary.totalOverdue)}</div>
          </div>
        </div>
        {ledger.summary.totalFees > 0 && (
          <div className="space-y-1.5">
            <div className="flex justify-between text-xs font-semibold text-slate-600">
              <span>Fee Payment Progress</span>
              <span>
                {Math.round((ledger.summary.totalPaid / ledger.summary.totalFees) * 100)}% Paid
              </span>
            </div>
            <StackedProgressBar
              segments={[
                { label: 'Paid', value: ledger.summary.totalPaid, color: '#10b981' },
                { label: 'Overdue', value: ledger.summary.totalOverdue, color: '#ef4444' },
                {
                  label: 'Upcoming',
                  value: Math.max(0, ledger.summary.totalPending - ledger.summary.totalOverdue),
                  color: '#f59e0b'
                }
              ]}
            />
          </div>
        )}
      </div>

      {/* Action Bar */}
      <div className="flex flex-wrap gap-2">
        {ledger.summary.totalPending > 0 && (
          <button
            onClick={() => setCollectDueId(null)}
            className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <IndianRupee className="h-4 w-4" />
            Collect Payment
          </button>
        )}
        {ledger.summary.totalPending > 0 && (
          <button
            onClick={() => void handleSendReminder()}
            className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <Send className="h-4 w-4" />
            Send Fee Reminder on WhatsApp
          </button>
        )}
        <button
          onClick={() => setShowPlanModal(true)}
          className="px-4 py-2 rounded-xl bg-white border border-slate-300 hover:bg-slate-50 text-slate-800 text-xs font-semibold inline-flex items-center gap-1.5"
        >
          <Plus className="h-4 w-4" />
          New / Regenerate Fee Plan
        </button>
      </div>

      <div className="grid lg:grid-cols-2 gap-6">
        {/* Installment Schedule */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 font-bold text-sm text-slate-900">
            Installment Schedule
          </div>
          <div className="divide-y divide-slate-100">
            {ledger.dues.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">No fee plan assigned yet.</div>
            ) : (
              ledger.dues.map((d) => {
                const rem = d.amount - d.paidAmount;
                return (
                  <div key={d.id} className="p-3.5 flex items-center justify-between gap-2 text-xs">
                    <div>
                      <div className="font-semibold text-slate-900">
                        Installment #{d.installmentNo} • Due {d.dueDate.slice(0, 10)}
                      </div>
                      <div className="text-slate-500">
                        Amount: {formatInr(d.amount)} • Paid: {formatInr(d.paidAmount)}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <span
                        className={`px-2 py-0.5 rounded-full font-semibold uppercase text-[10px] ${
                          d.status === 'paid'
                            ? 'bg-emerald-100 text-emerald-800'
                            : d.status === 'overdue'
                            ? 'bg-red-100 text-red-700'
                            : d.status === 'partial'
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-slate-100 text-slate-700'
                        }`}
                      >
                        {d.status}
                      </span>
                      {rem > 0 && (
                        <button
                          onClick={() => setCollectDueId(d.id)}
                          className="px-2.5 py-1 rounded-lg bg-blue-50 text-blue-700 font-semibold hover:bg-blue-100"
                        >
                          Pay
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Payments & Receipts */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 font-bold text-sm text-slate-900">
            Payment Receipts
          </div>
          <div className="divide-y divide-slate-100">
            {ledger.payments.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">No payments recorded yet.</div>
            ) : (
              ledger.payments.map((p) => (
                <div key={p.id} className="p-3.5 flex items-center justify-between gap-2 text-xs">
                  <div>
                    <div className="font-bold text-blue-900">{p.receiptNo}</div>
                    <div className="text-slate-500">
                      {new Date(p.paidAt).toLocaleDateString('en-IN')} • {p.method.toUpperCase()}
                      {p.reference ? ` (${p.reference})` : ''}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-emerald-700 text-sm">{formatInr(p.amount)}</span>
                    <button
                      onClick={() => setReceiptId(p.id)}
                      className="px-2.5 py-1 rounded-lg border border-slate-300 text-slate-700 font-semibold hover:bg-slate-50 inline-flex items-center gap-1"
                    >
                      <Receipt className="h-3.5 w-3.5" />
                      Receipt
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Recent WhatsApp Messages */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 font-bold text-sm text-slate-900 flex items-center gap-2">
            <MessageCircle className="h-4 w-4 text-emerald-600" />
            WhatsApp Communication Log
          </div>
          <div className="divide-y divide-slate-100">
            {recentMessages.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">No WhatsApp messages sent yet.</div>
            ) : (
              recentMessages.map((m) => (
                <div key={m.id} className="p-3.5 text-xs space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-slate-800">{m.template}</span>
                    <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 uppercase text-[10px] font-semibold">
                      {m.status}
                    </span>
                  </div>
                  <div className="text-slate-600">{m.body}</div>
                  {m.failureReason && <div className="text-red-600">{m.failureReason}</div>}
                </div>
              ))
            )}
          </div>
        </div>

        {/* Recent Attendance */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 font-bold text-sm text-slate-900">
            Recent Attendance
          </div>
          <div className="divide-y divide-slate-100">
            {recentAttendance.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">No attendance marked yet.</div>
            ) : (
              recentAttendance.slice(0, 10).map((a) => (
                <div key={a.id} className="p-3 flex items-center justify-between text-xs">
                  <span>
                    {a.date.slice(0, 10)} • {a.batch.name}
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded-full font-semibold uppercase text-[10px] ${
                      a.status === 'present'
                        ? 'bg-emerald-100 text-emerald-800'
                        : a.status === 'absent'
                        ? 'bg-red-100 text-red-700'
                        : 'bg-amber-100 text-amber-800'
                    }`}
                  >
                    {a.status}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {collectDueId !== undefined && (
        <CollectPaymentModal
          student={student}
          pendingAmount={ledger.summary.totalPending}
          specificDueId={collectDueId}
          onClose={() => setCollectDueId(undefined)}
          onSuccess={(newPaymentId) => {
            setCollectDueId(undefined);
            setReceiptId(newPaymentId);
            void load();
          }}
        />
      )}

      {receiptId && <ReceiptModal paymentId={receiptId} onClose={() => setReceiptId(null)} />}

      {showPlanModal && (
        <CreateFeePlanModal
          studentId={student.id}
          onClose={() => setShowPlanModal(false)}
          onSuccess={() => {
            setShowPlanModal(false);
            void load();
          }}
        />
      )}
    </div>
  );
}

function CreateFeePlanModal({
  studentId,
  onClose,
  onSuccess
}: {
  studentId: string;
  onClose: () => void;
  onSuccess: () => void;
}) {
  const [title, setTitle] = useState('Tuition Fee Plan');
  const [totalAmount, setTotalAmount] = useState('12000');
  const [installments, setInstallments] = useState('4');
  const [frequency, setFrequency] = useState<'monthly' | 'quarterly' | 'one_time'>('monthly');
  const [startDate, setStartDate] = useState(new Date().toISOString().slice(0, 10));
  const [forceReplace, setForceReplace] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await apiRequest('/api/v1/fees/plans', {
        method: 'POST',
        body: JSON.stringify({
          studentId,
          title,
          totalAmount: Number(totalAmount),
          installments: frequency === 'one_time' ? 1 : Number(installments),
          frequency,
          startDate,
          forceReplace
        })
      });
      onSuccess();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create fee plan');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl max-w-md w-full p-5 space-y-4 shadow-2xl">
        <h3 className="font-bold text-slate-900">Create Fee Plan</h3>
        <form onSubmit={handleSubmit} className="space-y-3">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Plan Title</label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Total Amount (Rs)</label>
              <input
                type="number"
                min={1}
                value={totalAmount}
                onChange={(e) => setTotalAmount(e.target.value)}
                required
                className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Frequency</label>
              <select
                value={frequency}
                onChange={(e) => setFrequency(e.target.value as typeof frequency)}
                className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm bg-white"
              >
                <option value="monthly">Monthly</option>
                <option value="quarterly">Quarterly</option>
                <option value="one_time">One-Time</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Installments</label>
              <input
                type="number"
                min={1}
                max={60}
                disabled={frequency === 'one_time'}
                value={frequency === 'one_time' ? '1' : installments}
                onChange={(e) => setInstallments(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Start Date</label>
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                required
                className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm"
              />
            </div>
          </div>

          {error && (
            <div className="text-xs bg-amber-50 text-amber-900 border border-amber-200 rounded-lg p-3 space-y-2">
              <div>{error}</div>
              <label className="flex items-center gap-2 font-semibold cursor-pointer">
                <input
                  type="checkbox"
                  checked={forceReplace}
                  onChange={(e) => setForceReplace(e.target.checked)}
                />
                <span>Confirm adding plan alongside existing paid installments</span>
              </label>
            </div>
          )}

          <div className="flex gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 py-2 rounded-xl border border-slate-300 text-xs font-semibold"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="flex-1 py-2 rounded-xl bg-blue-600 text-white text-xs font-semibold"
            >
              {submitting ? 'Generating...' : 'Generate Installments'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
