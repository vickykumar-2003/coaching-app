import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Download, IndianRupee, Receipt, Search, Send } from 'lucide-react';
import { formatInr } from '../shared/constants';
import { apiRequest, downloadAuthorizedFile } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { CollectPaymentModal } from '../components/CollectPaymentModal';
import { ReceiptModal } from '../components/ReceiptModal';

interface DueRow {
  id: string;
  installmentNo: number;
  dueDate: string;
  amount: number;
  paidAmount: number;
  status: string;
  student: {
    id: string;
    studentCode: string;
    name: string;
    parentPhone: string;
    whatsappOptIn: boolean;
  };
}

interface PaymentRow {
  id: string;
  receiptNo: string;
  amount: number;
  method: string;
  reference: string | null;
  paidAt: string;
  student: { id: string; studentCode: string; name: string; parentPhone: string };
  collector?: { name: string } | null;
}

export function FeesPage() {
  const { user, planInfo } = useAuth();
  const [tab, setTab] = useState<'dues' | 'receipts'>('dues');
  const [statusFilter, setStatusFilter] = useState('');
  const [search, setSearch] = useState('');
  const [dues, setDues] = useState<DueRow[]>([]);
  const [payments, setPayments] = useState<PaymentRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [banner, setBanner] = useState<{
    type: 'success' | 'error';
    text: string;
    waMeUrl?: string;
  } | null>(null);
  const [collectTarget, setCollectTarget] = useState<{
    student: { id: string; name: string; studentCode: string; whatsappOptIn: boolean };
    pendingAmount: number;
    dueId: string;
  } | null>(null);
  const [receiptId, setReceiptId] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      if (tab === 'dues') {
        const qs = new URLSearchParams();
        if (statusFilter) qs.set('status', statusFilter);
        if (search.trim()) qs.set('search', search.trim());
        const res = await apiRequest<DueRow[]>(`/api/v1/fees/dues?${qs.toString()}`);
        setDues(res);
      } else {
        const res = await apiRequest<PaymentRow[]>('/api/v1/fees/payments');
        setPayments(res);
      }
    } finally {
      setLoading(false);
    }
  }, [tab, statusFilter, search]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleSendReminder = async (studentId: string, name: string) => {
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
        text: `WhatsApp reminder ready for ${name}`,
        waMeUrl: res.waMeUrl
      });
    } catch (err) {
      setBanner({ type: 'error', text: err instanceof Error ? err.message : 'Failed to send reminder' });
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Fees & Dues Recovery</h1>
          <p className="text-xs text-slate-500">
            Track pending/overdue installments, collect payments & issue A5 receipts
          </p>
        </div>

        {user?.role === 'owner' && planInfo?.excelExports && (
          <div className="flex gap-2">
            <button
              onClick={() =>
                void downloadAuthorizedFile('/api/v1/dashboard/exports/dues.xlsx', 'dues-report.xlsx')
              }
              className="px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 hover:bg-slate-50"
            >
              <Download className="h-3.5 w-3.5" />
              Dues Excel
            </button>
            <button
              onClick={() =>
                void downloadAuthorizedFile(
                  '/api/v1/dashboard/exports/collections.xlsx',
                  'collections-report.xlsx'
                )
              }
              className="px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 hover:bg-slate-50"
            >
              <Download className="h-3.5 w-3.5" />
              Collections Excel
            </button>
          </div>
        )}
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

      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="inline-flex bg-slate-200/70 p-1 rounded-xl">
          <button
            onClick={() => setTab('dues')}
            className={`px-4 py-1.5 rounded-lg text-xs font-semibold ${
              tab === 'dues' ? 'bg-white text-blue-900 shadow-sm' : 'text-slate-600'
            }`}
          >
            Unpaid & Overdue Dues
          </button>
          <button
            onClick={() => setTab('receipts')}
            className={`px-4 py-1.5 rounded-lg text-xs font-semibold ${
              tab === 'receipts' ? 'bg-white text-blue-900 shadow-sm' : 'text-slate-600'
            }`}
          >
            Collected Receipts
          </button>
        </div>

        {tab === 'dues' && (
          <div className="flex gap-2 flex-1 sm:max-w-md">
            <div className="relative flex-1">
              <Search className="h-4 w-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search student or phone..."
                className="w-full pl-9 pr-3 py-2 border border-slate-300 rounded-xl text-xs bg-white"
              />
            </div>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-3 py-2 border border-slate-300 rounded-xl text-xs bg-white"
            >
              <option value="">All Unpaid</option>
              <option value="overdue">Overdue</option>
              <option value="partial">Partial</option>
              <option value="pending">Upcoming</option>
              <option value="paid">Paid</option>
            </select>
          </div>
        )}
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        {loading ? (
          <div className="p-10 text-center text-sm text-slate-500">Loading...</div>
        ) : tab === 'dues' ? (
          dues.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">No dues match this filter.</div>
          ) : (
            <div className="divide-y divide-slate-100">
              {dues.map((d) => {
                const rem = d.amount - d.paidAmount;
                return (
                  <div
                    key={d.id}
                    className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <Link
                          to={`/students/${d.student.id}`}
                          className="font-bold text-sm text-slate-900 hover:text-blue-700"
                        >
                          {d.student.name}
                        </Link>
                        <span className="text-[11px] font-mono text-slate-500">
                          {d.student.studentCode}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase ${
                            d.status === 'overdue'
                              ? 'bg-red-100 text-red-700'
                              : d.status === 'partial'
                              ? 'bg-amber-100 text-amber-800'
                              : d.status === 'paid'
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-slate-100 text-slate-700'
                          }`}
                        >
                          {d.status}
                        </span>
                      </div>
                      <div className="text-xs text-slate-500 mt-0.5">
                        Installment #{d.installmentNo} • Due {d.dueDate.slice(0, 10)} • Paid{' '}
                        {formatInr(d.paidAmount)} / {formatInr(d.amount)}
                      </div>
                    </div>

                    {rem > 0 && (
                      <div className="flex items-center gap-2">
                        <div className="text-right mr-2">
                          <div className="text-sm font-bold text-slate-900">{formatInr(rem)}</div>
                          <div className="text-[10px] text-slate-400">Remaining</div>
                        </div>
                        <button
                          onClick={() => void handleSendReminder(d.student.id, d.student.name)}
                          className="px-3 py-1.5 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-semibold inline-flex items-center gap-1"
                        >
                          <Send className="h-3.5 w-3.5" />
                          Remind
                        </button>
                        <button
                          onClick={() =>
                            setCollectTarget({
                              student: d.student,
                              pendingAmount: rem,
                              dueId: d.id
                            })
                          }
                          className="px-3 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-semibold inline-flex items-center gap-1"
                        >
                          <IndianRupee className="h-3.5 w-3.5" />
                          Collect
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )
        ) : payments.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">No payments recorded yet.</div>
        ) : (
          <div className="divide-y divide-slate-100">
            {payments.map((p) => (
              <div key={p.id} className="p-4 flex items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-blue-900 text-sm">{p.receiptNo}</span>
                    <Link
                      to={`/students/${p.student.id}`}
                      className="text-sm font-semibold text-slate-900 hover:underline"
                    >
                      {p.student.name}
                    </Link>
                  </div>
                  <div className="text-xs text-slate-500">
                    {new Date(p.paidAt).toLocaleString('en-IN')} • {p.method.toUpperCase()}
                    {p.reference ? ` (${p.reference})` : ''}
                    {p.collector ? ` • By ${p.collector.name}` : ''}
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <span className="font-bold text-emerald-700 text-base">{formatInr(p.amount)}</span>
                  <button
                    onClick={() => setReceiptId(p.id)}
                    className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1"
                  >
                    <Receipt className="h-3.5 w-3.5" />
                    Receipt
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {collectTarget && (
        <CollectPaymentModal
          student={collectTarget.student}
          pendingAmount={collectTarget.pendingAmount}
          specificDueId={collectTarget.dueId}
          onClose={() => setCollectTarget(null)}
          onSuccess={(newPaymentId) => {
            setCollectTarget(null);
            setReceiptId(newPaymentId);
            void loadData();
          }}
        />
      )}

      {receiptId && <ReceiptModal paymentId={receiptId} onClose={() => setReceiptId(null)} />}
    </div>
  );
}
