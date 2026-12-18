import { useEffect, useState } from 'react';
import { Download, MessageCircle, Printer, Share2, X } from 'lucide-react';
import { formatInr } from '../shared/constants';
import { apiRequest, downloadAuthorizedFile } from '../lib/api';

interface ReceiptPayload {
  receiptNo: string;
  paidAt: string;
  amount: number;
  method: string;
  reference: string | null;
  institute: {
    name: string;
    address: string | null;
    city: string | null;
    phone: string;
  };
  student: {
    id: string;
    studentCode: string;
    name: string;
    parentName: string | null;
    parentPhone: string;
    classGrade: string | null;
    whatsappOptIn: boolean;
    batches: string[];
  };
  collectorName: string | null;
  allocations: Array<{
    installmentNo: number;
    dueDate: string;
    allocatedAmount: number;
  }>;
  remainingBalance: number;
  whatsappShareText: string;
  waMeUrl?: string;
}

export function ReceiptModal({
  paymentId,
  onClose
}: {
  paymentId: string;
  onClose: () => void;
}) {
  const [receipt, setReceipt] = useState<ReceiptPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [waMeLink, setWaMeLink] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  useEffect(() => {
    setLoading(true);
    apiRequest<ReceiptPayload>(`/api/v1/fees/payments/${paymentId}/receipt`)
      .then(setReceipt)
      .catch((e: Error) => setErrorMsg(e.message))
      .finally(() => setLoading(false));
  }, [paymentId]);

  const handleSendWhatsApp = async () => {
    setSending(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const res = await apiRequest<{ waMeUrl?: string; mode?: string }>(
        `/api/v1/fees/payments/${paymentId}/send-receipt`,
        { method: 'POST' }
      );
      if (res.waMeUrl) {
        setWaMeLink(res.waMeUrl);
        if (res.mode !== 'meta_cloud') {
          window.open(res.waMeUrl, '_blank', 'noopener,noreferrer');
        }
      }
      setStatusMsg('WhatsApp receipt ready!');
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : 'Failed to send WhatsApp receipt');
    } finally {
      setSending(false);
    }
  };

  const handleShare = async () => {
    if (!receipt) return;
    if (navigator.share) {
      await navigator.share({
        title: `Fee Receipt ${receipt.receiptNo}`,
        text: receipt.whatsappShareText
      }).catch(() => {});
    } else {
      await navigator.clipboard.writeText(receipt.whatsappShareText);
      setStatusMsg('Receipt summary copied to clipboard!');
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl max-w-lg w-full shadow-2xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between no-print">
          <h3 className="font-bold text-slate-900">Fee Receipt</h3>
          <button onClick={onClose} className="p-1 rounded-lg hover:bg-slate-100 text-slate-500">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="p-5">
          {loading ? (
            <div className="py-12 text-center text-slate-500 text-sm">Loading receipt...</div>
          ) : receipt ? (
            <div className="space-y-4">
              <div className="border border-slate-200 rounded-xl overflow-hidden">
                <div className="bg-blue-900 text-white p-4">
                  <div className="font-bold text-base">{receipt.institute.name}</div>
                  <div className="text-xs text-blue-100">
                    {[receipt.institute.address, receipt.institute.city, `Ph: ${receipt.institute.phone}`]
                      .filter(Boolean)
                      .join(' • ')}
                  </div>
                </div>
                <div className="p-4 space-y-3 text-sm">
                  <div className="flex justify-between items-start border-b border-slate-100 pb-2">
                    <div>
                      <div className="text-xs text-slate-500 uppercase font-semibold">Receipt No</div>
                      <div className="font-bold text-blue-900">{receipt.receiptNo}</div>
                    </div>
                    <div className="text-right">
                      <div className="text-xs text-slate-500 uppercase font-semibold">Date</div>
                      <div className="font-medium">
                        {new Date(receipt.paidAt).toLocaleDateString('en-IN', {
                          day: '2-digit',
                          month: 'short',
                          year: 'numeric'
                        })}
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div>
                      <span className="text-slate-500">Student:</span>{' '}
                      <span className="font-semibold text-slate-900">{receipt.student.name}</span>
                    </div>
                    <div>
                      <span className="text-slate-500">ID:</span>{' '}
                      <span className="font-semibold">{receipt.student.studentCode}</span>
                    </div>
                    <div>
                      <span className="text-slate-500">Parent:</span>{' '}
                      <span>{receipt.student.parentName || '-'}</span>
                    </div>
                    <div>
                      <span className="text-slate-500">Phone:</span>{' '}
                      <span>{receipt.student.parentPhone}</span>
                    </div>
                  </div>

                  <div className="bg-slate-50 rounded-lg p-3 space-y-1.5">
                    <div className="text-xs font-semibold text-slate-600 uppercase">Installments Covered</div>
                    {receipt.allocations.map((a, idx) => (
                      <div key={idx} className="flex justify-between text-xs">
                        <span>
                          Installment #{a.installmentNo} (Due{' '}
                          {new Date(a.dueDate).toLocaleDateString('en-IN', {
                            day: '2-digit',
                            month: 'short'
                          })}
                          )
                        </span>
                        <span className="font-semibold">{formatInr(a.allocatedAmount)}</span>
                      </div>
                    ))}
                  </div>

                  <div className="bg-blue-50 rounded-lg p-3 flex items-center justify-between">
                    <div>
                      <div className="text-xs text-blue-700 font-medium">
                        Paid via {receipt.method.toUpperCase()}
                        {receipt.reference ? ` (${receipt.reference})` : ''}
                      </div>
                      <div className="text-xs text-slate-600">
                        Remaining Balance: {formatInr(receipt.remainingBalance)}
                      </div>
                    </div>
                    <div className="text-xl font-bold text-blue-900">{formatInr(receipt.amount)}</div>
                  </div>
                </div>
              </div>

              {statusMsg && (
                <div className="text-xs bg-emerald-50 text-emerald-800 border border-emerald-200 rounded-lg p-2.5 flex items-center justify-between gap-2">
                  <span>{statusMsg}</span>
                  {(waMeLink || receipt.waMeUrl) && (
                    <a
                      href={waMeLink || receipt.waMeUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-bold underline"
                    >
                      Open WhatsApp →
                    </a>
                  )}
                </div>
              )}
              {errorMsg && (
                <div className="text-xs bg-red-50 text-red-700 border border-red-200 rounded-lg p-2.5">
                  {errorMsg}
                </div>
              )}

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 no-print">
                <button
                  onClick={() => window.print()}
                  className="flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 text-slate-700 text-xs font-semibold hover:bg-slate-50"
                >
                  <Printer className="h-3.5 w-3.5" />
                  Print
                </button>
                <button
                  onClick={() =>
                    void downloadAuthorizedFile(
                      `/api/v1/fees/payments/${paymentId}/receipt.pdf`,
                      `${receipt.receiptNo}.pdf`
                    )
                  }
                  className="flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 text-slate-700 text-xs font-semibold hover:bg-slate-50"
                >
                  <Download className="h-3.5 w-3.5" />
                  A5 PDF
                </button>
                <button
                  onClick={handleSendWhatsApp}
                  disabled={sending || !receipt.student.whatsappOptIn}
                  title={
                    receipt.student.whatsappOptIn
                      ? 'Send receipt on WhatsApp'
                      : 'Parent has not opted in to WhatsApp'
                  }
                  className="flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 disabled:opacity-50"
                >
                  <MessageCircle className="h-3.5 w-3.5" />
                  {sending ? 'Sending...' : 'WhatsApp'}
                </button>
                <button
                  onClick={handleShare}
                  className="flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700"
                >
                  <Share2 className="h-3.5 w-3.5" />
                  Share
                </button>
              </div>
            </div>
          ) : (
            <div className="text-sm text-red-600">{errorMsg || 'Receipt unavailable'}</div>
          )}
        </div>
      </div>
    </div>
  );
}
