import React, { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  CheckCircle2,
  FileSpreadsheet,
  Search,
  Upload,
  UserPlus,
  X
} from 'lucide-react';
import { formatInr } from '../shared/constants';
import { apiRequest } from '../lib/api';

interface BatchOption {
  id: string;
  name: string;
  subject: string;
}

interface StudentRow {
  id: string;
  studentCode: string;
  name: string;
  parentName: string | null;
  parentPhone: string;
  whatsappOptIn: boolean;
  classGrade: string | null;
  status: string;
  batches: Array<{ id: string; name: string }>;
  feeSummary: {
    totalFees: number;
    totalPaid: number;
    totalPending: number;
    totalOverdue: number;
  };
}

interface CsvPreviewResult {
  headers: string[];
  totalRows: number;
  validCount: number;
  invalidCount: number;
  errors: Array<{ rowNumber: number; raw: Record<string, string>; reasons: string[] }>;
  sampleValidRows: Array<{
    rowNumber: number;
    name: string;
    parentPhone: string;
    classGrade: string | null;
    monthlyFee: number | null;
  }>;
}

export function StudentsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [students, setStudents] = useState<StudentRow[]>([]);
  const [batches, setBatches] = useState<BatchOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [batchId, setBatchId] = useState('');
  const [status, setStatus] = useState('active');
  const [showAdmit, setShowAdmit] = useState(searchParams.get('admit') === '1');
  const [showCsv, setShowCsv] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (search.trim()) qs.set('search', search.trim());
      if (batchId) qs.set('batchId', batchId);
      if (status) qs.set('status', status);

      const [studs, bts] = await Promise.all([
        apiRequest<StudentRow[]>(`/api/v1/students?${qs.toString()}`),
        apiRequest<BatchOption[]>('/api/v1/batches')
      ]);
      setStudents(studs);
      setBatches(bts);
    } finally {
      setLoading(false);
    }
  }, [search, batchId, status]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Students Directory</h1>
          <p className="text-xs text-slate-500">Admit in under 3 minutes or bulk-import from Excel CSV</p>
        </div>
        <div className="flex gap-2">
          <button
            onClick={() => setShowCsv(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-semibold"
          >
            <FileSpreadsheet className="h-4 w-4" />
            CSV Import
          </button>
          <button
            onClick={() => setShowAdmit(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold"
          >
            <UserPlus className="h-4 w-4" />
            Admit Student
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white rounded-2xl border border-slate-200 p-3 grid sm:grid-cols-4 gap-2.5">
        <div className="relative sm:col-span-2">
          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by student name, phone, or ID..."
            className="w-full pl-9 pr-3 py-2 border border-slate-300 rounded-xl text-xs focus:ring-2 focus:ring-blue-500 outline-none"
          />
        </div>
        <select
          value={batchId}
          onChange={(e) => setBatchId(e.target.value)}
          className="px-3 py-2 border border-slate-300 rounded-xl text-xs bg-white"
        >
          <option value="">All Batches</option>
          {batches.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
            </option>
          ))}
        </select>
        <select
          value={status}
          onChange={(e) => setStatus(e.target.value)}
          className="px-3 py-2 border border-slate-300 rounded-xl text-xs bg-white"
        >
          <option value="active">Active Only</option>
          <option value="inactive">Inactive / Left</option>
          <option value="">All Statuses</option>
        </select>
      </div>

      {/* Students Table/Cards */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        {loading ? (
          <div className="p-10 text-center text-sm text-slate-500">Loading students...</div>
        ) : students.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">
            No students match your search/filter.
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {students.map((s) => (
              <Link
                key={s.id}
                to={`/students/${s.id}`}
                className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50 transition-colors"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-bold text-slate-900 text-sm">{s.name}</span>
                    <span className="text-[11px] font-mono bg-slate-100 text-slate-600 px-2 py-0.5 rounded">
                      {s.studentCode}
                    </span>
                    {s.status === 'inactive' && (
                      <span className="text-[10px] font-semibold bg-slate-200 text-slate-700 px-2 py-0.5 rounded-full">
                        INACTIVE
                      </span>
                    )}
                    {!s.whatsappOptIn && (
                      <span className="text-[10px] font-semibold bg-amber-100 text-amber-800 px-2 py-0.5 rounded-full">
                        No WA Opt-in
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-slate-500 mt-1">
                    Parent: {s.parentName || '-'} ({s.parentPhone})
                    {s.classGrade ? ` • ${s.classGrade}` : ''}
                    {s.batches.length > 0 && ` • ${s.batches.map((b) => b.name).join(', ')}`}
                  </div>
                </div>

                <div className="flex items-center gap-4 shrink-0">
                  <div className="text-right">
                    {s.feeSummary.totalPending > 0 ? (
                      <>
                        <div
                          className={`text-sm font-bold ${
                            s.feeSummary.totalOverdue > 0 ? 'text-red-600' : 'text-amber-700'
                          }`}
                        >
                          {formatInr(s.feeSummary.totalPending)} due
                        </div>
                        <div className="text-[11px] text-slate-400">
                          Paid {formatInr(s.feeSummary.totalPaid)}
                        </div>
                      </>
                    ) : (
                      <div className="text-xs font-semibold text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-full">
                        Fees Clear
                      </div>
                    )}
                  </div>
                </div>
              </Link>
            ))}
          </div>
        )}
      </div>

      {showAdmit && (
        <AdmitStudentModal
          batches={batches}
          onClose={() => {
            setShowAdmit(false);
            if (searchParams.get('admit')) {
              searchParams.delete('admit');
              setSearchParams(searchParams);
            }
          }}
          onSuccess={() => {
            setShowAdmit(false);
            void loadData();
          }}
        />
      )}

      {showCsv && (
        <CsvImportModal
          onClose={() => setShowCsv(false)}
          onSuccess={() => {
            setShowCsv(false);
            void loadData();
          }}
        />
      )}
    </div>
  );
}

function AdmitStudentModal({
  batches,
  onClose,
  onSuccess
}: {
  batches: BatchOption[];
  onClose: () => void;
  onSuccess: () => void;
}) {
  const [name, setName] = useState('');
  const [parentName, setParentName] = useState('');
  const [parentPhone, setParentPhone] = useState('');
  const [whatsappOptIn, setWhatsappOptIn] = useState(true);
  const [classGrade, setClassGrade] = useState('');
  const [selectedBatches, setSelectedBatches] = useState<string[]>([]);
  const [notes, setNotes] = useState('');

  // Quick fee plan right in admission form
  const [createFeePlan, setCreateFeePlan] = useState(true);
  const [totalAmount, setTotalAmount] = useState('12000');
  const [installments, setInstallments] = useState('4');
  const [frequency, setFrequency] = useState<'monthly' | 'quarterly' | 'one_time'>('monthly');
  const [startDate, setStartDate] = useState(new Date().toISOString().slice(0, 10));

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const toggleBatch = (id: string) => {
    setSelectedBatches((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await apiRequest('/api/v1/students', {
        method: 'POST',
        body: JSON.stringify({
          name,
          parentName: parentName || null,
          parentPhone,
          whatsappOptIn,
          classGrade: classGrade || null,
          notes: notes || null,
          batchIds: selectedBatches,
          ...(createFeePlan
            ? {
                feePlan: {
                  totalAmount: Number(totalAmount),
                  installments: frequency === 'one_time' ? 1 : Number(installments),
                  frequency,
                  startDate
                }
              }
            : {})
        })
      });
      onSuccess();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to admit student');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl max-w-lg w-full shadow-2xl overflow-hidden my-8">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <h3 className="font-bold text-slate-900">New Student Admission</h3>
          <button onClick={onClose} className="p-1 rounded-lg hover:bg-slate-100 text-slate-500">
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4 max-h-[80vh] overflow-y-auto">
          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Student Name *</label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
                placeholder="e.g. Riya Sharma"
                className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Class / Grade</label>
              <input
                type="text"
                value={classGrade}
                onChange={(e) => setClassGrade(e.target.value)}
                placeholder="Class 10 / JEE"
                className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm"
              />
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Parent Name</label>
              <input
                type="text"
                value={parentName}
                onChange={(e) => setParentName(e.target.value)}
                placeholder="Father / Mother name"
                className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Parent WhatsApp No (10 digits) *
              </label>
              <input
                type="tel"
                value={parentPhone}
                onChange={(e) => setParentPhone(e.target.value)}
                required
                placeholder="98XXXXXXXX"
                className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm"
              />
            </div>
          </div>

          <label className="flex items-start gap-2.5 p-3 rounded-xl bg-emerald-50 border border-emerald-200 cursor-pointer">
            <input
              type="checkbox"
              checked={whatsappOptIn}
              onChange={(e) => setWhatsappOptIn(e.target.checked)}
              className="mt-0.5 rounded border-emerald-400 text-emerald-600"
            />
            <div className="text-xs">
              <span className="font-semibold text-emerald-900 block">
                Parent WhatsApp Opt-In Consent
              </span>
              <span className="text-emerald-700">
                Required to send fee reminders, receipts & absence alerts on WhatsApp.
              </span>
            </div>
          </label>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">Assign Batches</label>
            <div className="flex flex-wrap gap-2">
              {batches.map((b) => (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => toggleBatch(b.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold border ${
                    selectedBatches.includes(b.id)
                      ? 'bg-blue-600 text-white border-blue-600'
                      : 'bg-white text-slate-700 border-slate-300'
                  }`}
                >
                  {b.name}
                </button>
              ))}
            </div>
          </div>

          <div className="border-t border-slate-200 pt-3 space-y-3">
            <label className="flex items-center gap-2 text-xs font-bold text-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={createFeePlan}
                onChange={(e) => setCreateFeePlan(e.target.checked)}
              />
              <span>Create Fee Plan Now</span>
            </label>

            {createFeePlan && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 bg-slate-50 p-3 rounded-xl">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Total (Rs)</label>
                  <input
                    type="number"
                    min={1}
                    value={totalAmount}
                    onChange={(e) => setTotalAmount(e.target.value)}
                    required
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Frequency</label>
                  <select
                    value={frequency}
                    onChange={(e) => setFrequency(e.target.value as typeof frequency)}
                    className="w-full px-2 py-1.5 border border-slate-300 rounded-lg text-xs bg-white"
                  >
                    <option value="monthly">Monthly</option>
                    <option value="quarterly">Quarterly</option>
                    <option value="one_time">One-Time</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Installments</label>
                  <input
                    type="number"
                    min={1}
                    max={36}
                    disabled={frequency === 'one_time'}
                    value={frequency === 'one_time' ? '1' : installments}
                    onChange={(e) => setInstallments(e.target.value)}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs disabled:bg-slate-200"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Start Date</label>
                  <input
                    type="date"
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    required
                    className="w-full px-2 py-1.5 border border-slate-300 rounded-lg text-xs"
                  />
                </div>
              </div>
            )}
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Notes</label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Optional admission notes"
              className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm"
            />
          </div>

          {error && (
            <div className="text-xs bg-red-50 text-red-700 border border-red-200 rounded-lg p-2.5">
              {error}
            </div>
          )}

          <div className="flex gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 py-2.5 rounded-xl border border-slate-300 text-sm font-semibold text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="flex-1 py-2.5 rounded-xl bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700 disabled:opacity-50"
            >
              {submitting ? 'Admitting...' : 'Admit Student'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function CsvImportModal({ onClose, onSuccess }: { onClose: () => void; onSuccess: () => void }) {
  const [csvText, setCsvText] = useState(
    'name,parent_name,parent_phone,class_grade,monthly_fee,batch,whatsapp_opt_in\nKaran Mehta,Rajiv Mehta,9822200001,Class 10,2500,Class 10 Morning Maths,true\nPriya Singh,Anil Singh,invalid-phone,Class 10,2500,Class 10 Morning Maths,true'
  );
  const [preview, setPreview] = useState<CsvPreviewResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    setCsvText(text);
    setPreview(null);
  };

  const handlePreview = async () => {
    setError(null);
    setLoading(true);
    try {
      const res = await apiRequest<CsvPreviewResult>('/api/v1/students/import/preview', {
        method: 'POST',
        body: JSON.stringify({ csvText })
      });
      setPreview(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Preview failed');
    } finally {
      setLoading(false);
    }
  };

  const handleCommit = async () => {
    setError(null);
    setLoading(true);
    try {
      await apiRequest('/api/v1/students/import/commit', {
        method: 'POST',
        body: JSON.stringify({ csvText })
      });
      onSuccess();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Import failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl max-w-2xl w-full shadow-2xl overflow-hidden my-8">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h3 className="font-bold text-slate-900">Bulk CSV Student Import</h3>
            <p className="text-xs text-slate-500">Upload Excel-exported CSV with row-by-row validation preview</p>
          </div>
          <button onClick={onClose} className="p-1 rounded-lg hover:bg-slate-100 text-slate-500">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="p-5 space-y-4 max-h-[80vh] overflow-y-auto">
          <div className="flex items-center gap-3">
            <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold cursor-pointer">
              <Upload className="h-4 w-4" />
              Choose .CSV File
              <input type="file" accept=".csv,text/csv" onChange={handleFileUpload} className="hidden" />
            </label>
            <span className="text-xs text-slate-500">
              Columns: name, parent_name, parent_phone, class_grade, monthly_fee, batch, whatsapp_opt_in
            </span>
          </div>

          <textarea
            rows={6}
            value={csvText}
            onChange={(e) => {
              setCsvText(e.target.value);
              setPreview(null);
            }}
            className="w-full p-3 border border-slate-300 rounded-xl font-mono text-xs"
          />

          {preview && (
            <div className="space-y-3 border border-slate-200 rounded-xl p-4 bg-slate-50">
              <div className="flex flex-wrap gap-3 text-xs font-semibold">
                <span>Total Rows: {preview.totalRows}</span>
                <span className="text-emerald-700">Valid: {preview.validCount}</span>
                <span className="text-red-600">Invalid: {preview.invalidCount}</span>
              </div>

              {preview.errors.length > 0 && (
                <div className="bg-red-50 border border-red-200 rounded-lg p-3 space-y-1.5 max-h-40 overflow-y-auto">
                  <div className="text-xs font-bold text-red-800">Invalid Rows (Skipped on import):</div>
                  {preview.errors.map((err) => (
                    <div key={err.rowNumber} className="text-xs text-red-700">
                      <strong>Row {err.rowNumber}:</strong> {err.reasons.join('; ')}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {error && (
            <div className="text-xs bg-red-50 text-red-700 border border-red-200 rounded-lg p-2.5">
              {error}
            </div>
          )}

          <div className="flex gap-2 justify-end">
            <button
              type="button"
              onClick={handlePreview}
              disabled={loading}
              className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Validate Preview
            </button>
            {preview && preview.validCount > 0 && (
              <button
                type="button"
                onClick={handleCommit}
                disabled={loading}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <CheckCircle2 className="h-4 w-4" />
                Import {preview.validCount} Valid Students
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
