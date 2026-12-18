import { useCallback, useEffect, useState } from 'react';
import { ExternalLink, MessageCircle, Play, RefreshCw } from 'lucide-react';
import { buildWaMeUrl } from '../shared/constants';
import { apiRequest } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { StackedProgressBar } from '../components/Charts';

interface WhatsappStats {
  totalThisMonth: number;
  sentCount: number;
  queuedCount: number;
  failedCount: number;
  cancelledCount: number;
  totalSpendInr: number;
  dailyLimit: number;
  freeCreditsTotal: number;
}

interface WhatsappTemplate {
  key: string;
  category: string;
  trigger: string;
  sample: string;
}

interface MessageRow {
  id: string;
  template: string;
  body: string;
  recipientPhone: string;
  status: string;
  failureReason: string | null;
  cost: number;
  createdAt: string;
  student?: { id: string; name: string; studentCode: string } | null;
}

export function WhatsappPage() {
  const { user } = useAuth();
  const [stats, setStats] = useState<WhatsappStats | null>(null);
  const [templates, setTemplates] = useState<WhatsappTemplate[]>([]);
  const [messages, setMessages] = useState<MessageRow[]>([]);
  const [statusFilter, setStatusFilter] = useState<'all' | 'delivered' | 'queued' | 'failed'>('all');
  const [loading, setLoading] = useState(true);
  const [runningCron, setRunningCron] = useState(false);
  const [banner, setBanner] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [s, t, m] = await Promise.all([
        apiRequest<WhatsappStats>('/api/v1/whatsapp/stats'),
        apiRequest<WhatsappTemplate[]>('/api/v1/whatsapp/templates'),
        apiRequest<MessageRow[]>('/api/v1/whatsapp/messages')
      ]);
      setStats(s);
      setTemplates(t);
      setMessages(m);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleRunDailyReminders = async () => {
    setRunningCron(true);
    setBanner(null);
    try {
      const res = await apiRequest<{
        dueSoonQueued: number;
        overdueQueued: number;
        skipped: number;
      }>('/api/v1/whatsapp/run-daily-reminders', { method: 'POST' });
      setBanner(
        `Daily reminder sweep complete: ${res.dueSoonQueued} due-soon + ${res.overdueQueued} overdue reminders queued (${res.skipped} skipped due to opt-out/rate/trial).`
      );
      setTimeout(() => void load(), 800);
    } catch (err) {
      setBanner(err instanceof Error ? err.message : 'Failed to run daily reminders');
    } finally {
      setRunningCron(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">WhatsApp Automation & Log</h1>
          <p className="text-xs text-slate-500">
            Pre-approved Hindi-English templates, 10:00 IST fee reminder job & delivery cost audit
          </p>
        </div>
        <div className="flex gap-2">
          <button
            onClick={() => void load()}
            className="px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </button>
          {user?.role === 'owner' && (
            <button
              onClick={() => void handleRunDailyReminders()}
              disabled={runningCron}
              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              <Play className="h-3.5 w-3.5" />
              {runningCron ? 'Running...' : 'Run 10:00 IST Fee Reminders Now'}
            </button>
          )}
        </div>
      </div>

      {banner && (
        <div className="rounded-xl p-3 text-xs font-medium bg-blue-50 text-blue-900 border border-blue-200">
          {banner}
        </div>
      )}

      {stats && (
        <div className="space-y-3">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
              <div className="text-xs text-slate-500">Sent / Delivered (Month)</div>
              <div className="text-xl font-bold text-emerald-700 mt-1">{stats.sentCount}</div>
            </div>
            <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
              <div className="text-xs text-slate-500">Monthly Spend</div>
              <div className="text-xl font-bold text-slate-900 mt-1">
                Rs {stats.totalSpendInr.toFixed(2)}
              </div>
            </div>
            <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
              <div className="text-xs text-slate-500">Queued / Cancelled</div>
              <div className="text-xl font-bold text-amber-700 mt-1">
                {stats.queuedCount} / {stats.cancelledCount}
              </div>
            </div>
            <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
              <div className="text-xs text-slate-500">Daily Rate Limit</div>
              <div className="text-xl font-bold text-slate-900 mt-1">{stats.dailyLimit}/day</div>
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-2">
            <div className="flex justify-between text-xs font-semibold text-slate-600">
              <span>Monthly Delivery Breakdown</span>
              <span>{stats.totalThisMonth} total attempts</span>
            </div>
            <StackedProgressBar
              segments={[
                { label: 'Sent/Delivered', value: stats.sentCount, color: '#10b981' },
                { label: 'Queued', value: stats.queuedCount, color: '#f59e0b' },
                { label: 'Failed', value: stats.failedCount, color: '#ef4444' },
                { label: 'Cancelled', value: stats.cancelledCount, color: '#94a3b8' }
              ]}
            />
          </div>
        </div>
      )}

      <div className="grid lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="font-bold text-sm text-slate-900 flex items-center gap-2">
              <MessageCircle className="h-4 w-4 text-emerald-600" />
              Delivery Log & Cost Audit
            </div>
            <div className="inline-flex bg-slate-100 p-1 rounded-xl self-start">
              {(
                [
                  ['all', 'All'],
                  ['delivered', 'Delivered/Read'],
                  ['queued', 'Queued'],
                  ['failed', 'Failed']
                ] as const
              ).map(([k, lbl]) => (
                <button
                  key={k}
                  onClick={() => setStatusFilter(k)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold ${
                    statusFilter === k ? 'bg-white text-blue-900 shadow-sm' : 'text-slate-600'
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>
          </div>
          {loading ? (
            <div className="p-8 text-center text-xs text-slate-500">Loading messages...</div>
          ) : messages.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">No messages sent yet.</div>
          ) : (
            <div className="divide-y divide-slate-100 max-h-[540px] overflow-y-auto">
              {messages
                .filter((m) => {
                  if (statusFilter === 'delivered') {
                    return ['sent', 'delivered', 'read'].includes(m.status);
                  }
                  if (statusFilter === 'queued') return m.status === 'queued';
                  if (statusFilter === 'failed') {
                    return m.status === 'failed' || m.status === 'cancelled';
                  }
                  return true;
                })
                .map((m) => (
                <div key={m.id} className="p-4 text-xs space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="font-semibold text-slate-900">
                      {m.student ? `${m.student.name} (${m.student.studentCode})` : m.recipientPhone} •{' '}
                      <span className="font-mono text-blue-800">{m.template}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-slate-400">Rs {m.cost.toFixed(2)}</span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                          m.status === 'read' || m.status === 'delivered'
                            ? 'bg-emerald-100 text-emerald-800'
                            : m.status === 'sent'
                            ? 'bg-blue-100 text-blue-800'
                            : m.status === 'failed'
                            ? 'bg-red-100 text-red-700'
                            : 'bg-slate-100 text-slate-700'
                        }`}
                      >
                        {m.status}
                      </span>
                    </div>
                  </div>
                  <div className="text-slate-600 bg-slate-50 p-2 rounded-lg">{m.body}</div>
                  {m.failureReason && <div className="text-red-600 font-medium">{m.failureReason}</div>}
                  <div className="text-[10px] text-slate-400 flex items-center justify-between gap-2">
                    <span>
                      To: +91 {m.recipientPhone} • {new Date(m.createdAt).toLocaleString('en-IN')}
                    </span>
                    <a
                      href={buildWaMeUrl(m.recipientPhone, m.body)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-emerald-700 font-semibold hover:underline inline-flex items-center gap-1"
                    >
                      Open in WhatsApp
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden h-fit">
          <div className="px-5 py-3.5 border-b border-slate-200 font-bold text-sm text-slate-900">
            Approved Meta Utility Templates
          </div>
          <div className="divide-y divide-slate-100">
            {templates.map((t) => (
              <div key={t.key} className="p-3.5 text-xs space-y-1">
                <div className="flex items-center justify-between">
                  <span className="font-mono font-bold text-blue-900">{t.key}</span>
                  <span className="text-[10px] bg-slate-100 px-2 py-0.5 rounded">{t.category}</span>
                </div>
                <div className="text-[11px] text-emerald-700 font-medium">Trigger: {t.trigger}</div>
                <div className="text-slate-600 italic">{t.sample}</div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
