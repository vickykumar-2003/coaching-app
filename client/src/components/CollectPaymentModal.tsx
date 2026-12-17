import React, { useState } from 'react';
import { IndianRupee, X } from 'lucide-react';
import { formatInr, type PaymentMethod } from '../shared/constants';
import { apiRequest } from '../lib/api';

export function CollectPaymentModal({
  student,
  pendingAmount,
  specificDueId,
  onClose,
  onSuccess
}: {
  student: { id: string; name: string; studentCode?: string; whatsappOptIn?: boolean };
  pendingAmount: number;
  specificDueId?: string | null;
  onClose: () => void;
  onSuccess: (paymentId: string) => void;
}) {
  const [amount, setAmount] = useState(String(pendingAmount > 0 ? pendingAmount : ''));
  const [method, setMethod] = useState<PaymentMethod>('upi');
  const [reference, setReference] = useState('');
  const [sendWhatsAppReceipt, setSendWhatsAppReceipt] = useState(Boolean(student.whatsappOptIn ?? true));
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const numAmount = Number(amount);
    if (!Number.isInteger(numAmount) || numAmount <= 0) {
      setError('Enter a valid whole rupee amount');
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiRequest<{ payment: { id: string } }>('/api/v1/fees/payments', {
        method: 'POST',
        body: JSON.stringify({
          studentId: student.id,
          amount: numAmount,
          method,
          reference: reference.trim() || null,
          specificDueId: specificDueId || null,
          sendWhatsAppReceipt
        })
      });
      onSuccess(res.payment.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Payment failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl max-w-md w-full shadow-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h3 className="font-bold text-slate-900">Collect Fee Payment</h3>
            <p className="text-xs text-slate-500">
              {student.name} {student.studentCode ? `(${student.studentCode})` : ''} • Pending:{' '}
              {formatInr(pendingAmount)}
            </p>
          </div>
          <button onClick={onClose} className="p-1 rounded-lg hover:bg-slate-100 text-slate-500">
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Amount (Rs)</label>
            <div className="relative">
              <IndianRupee className="h-4 w-4 text-slate-400 absolute left-3 top-3" />
              <input
                type="number"
                min={1}
                max={pendingAmount > 0 ? pendingAmount : undefined}
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                required
                className="w-full pl-9 pr-3 py-2.5 border border-slate-300 rounded-xl text-base font-bold focus:ring-2 focus:ring-blue-500 outline-none"
              />
            </div>
            <p className="text-[11px] text-slate-500 mt-1">
              {specificDueId
                ? 'Allocates to selected installment first, then oldest unpaid dues.'
                : 'Auto-allocates oldest unpaid installments first inside one ACID transaction.'}
            </p>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">Payment Method</label>
            <div className="grid grid-cols-4 gap-2">
              {(['upi', 'cash', 'bank', 'cheque'] as PaymentMethod[]).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setMethod(m)}
                  className={`py-2 rounded-lg text-xs font-semibold uppercase border ${
                    method === m
                      ? 'bg-blue-600 text-white border-blue-600'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Reference / Transaction ID (Optional)
            </label>
            <input
              type="text"
              value={reference}
              onChange={(e) => setReference(e.target.value)}
              placeholder={method === 'upi' ? 'e.g. UPI Ref 412398...' : 'Note or cheque number'}
              className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm focus:ring-2 focus:ring-blue-500 outline-none"
            />
          </div>

          <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={sendWhatsAppReceipt}
              onChange={(e) => setSendWhatsAppReceipt(e.target.checked)}
              className="rounded border-slate-300 text-blue-600"
            />
            <span>Auto-send WhatsApp receipt to parent</span>
          </label>

          {error && (
            <div className="text-xs bg-red-50 text-red-700 border border-red-200 rounded-lg p-2.5">
              {error}
            </div>
          )}

          <div className="flex gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 py-2.5 rounded-xl border border-slate-300 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="flex-1 py-2.5 rounded-xl bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700 disabled:opacity-50"
            >
              {submitting ? 'Recording...' : 'Record & Get Receipt'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
