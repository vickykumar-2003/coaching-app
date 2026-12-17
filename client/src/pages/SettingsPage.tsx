import React, { useCallback, useEffect, useState } from 'react';
import { Check, Plus, Shield, Users } from 'lucide-react';
import { formatInr, type PlanDefinition } from '../shared/constants';
import { apiRequest } from '../lib/api';
import { useAuth } from '../context/AuthContext';

interface StaffRow {
  id: string;
  name: string;
  phone: string;
  role: string;
  isActive: boolean;
}

interface AuditLogRow {
  id: string;
  action: string;
  entityType: string;
  createdAt: string;
  details: Record<string, unknown>;
  user?: { name: string; role: string } | null;
}

export function SettingsPage() {
  const { user, institute, refreshSession } = useAuth();
  const isOwner = user?.role === 'owner';

  const [name, setName] = useState(institute?.name || '');
  const [city, setCity] = useState(institute?.city || '');
  const [address, setAddress] = useState(institute?.address || '');
  const [upiId, setUpiId] = useState(institute?.upiId || '');
  const [overdueGraceDays, setOverdueGraceDays] = useState(String(institute?.overdueGraceDays ?? 7));
  const [whatsappDailyLimit, setWhatsappDailyLimit] = useState(
    String(institute?.whatsappDailyLimit ?? 500)
  );

  const [staff, setStaff] = useState<StaffRow[]>([]);
  const [plans, setPlans] = useState<PlanDefinition[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogRow[]>([]);
  const [newStaffName, setNewStaffName] = useState('');
  const [newStaffPhone, setNewStaffPhone] = useState('');
  const [newStaffRole, setNewStaffRole] = useState<'teacher' | 'admin'>('teacher');
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const loadData = useCallback(async () => {
    const [instRes, staffRes] = await Promise.all([
      apiRequest<{ availablePlans: PlanDefinition[] }>('/api/v1/institute'),
      apiRequest<StaffRow[]>('/api/v1/institute/staff')
    ]);
    setPlans(instRes.availablePlans);
    setStaff(staffRes);
    if (isOwner) {
      const logs = await apiRequest<AuditLogRow[]>('/api/v1/institute/audit-logs');
      setAuditLogs(logs);
    }
  }, [isOwner]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setBanner(null);
    try {
      await apiRequest('/api/v1/institute', {
        method: 'PATCH',
        body: JSON.stringify({
          name,
          city: city || null,
          address: address || null,
          upiId: upiId || null,
          overdueGraceDays: Number(overdueGraceDays),
          whatsappDailyLimit: Number(whatsappDailyLimit)
        })
      });
      await refreshSession();
      setBanner({ type: 'success', text: 'Institute settings saved!' });
    } catch (err) {
      setBanner({ type: 'error', text: err instanceof Error ? err.message : 'Save failed' });
    }
  };

  const handleAddStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    setBanner(null);
    try {
      await apiRequest('/api/v1/institute/staff', {
        method: 'POST',
        body: JSON.stringify({
          name: newStaffName,
          phone: newStaffPhone,
          role: newStaffRole
        })
      });
      setNewStaffName('');
      setNewStaffPhone('');
      setBanner({ type: 'success', text: 'Staff account added! They can now login with Phone OTP.' });
      void loadData();
    } catch (err) {
      setBanner({ type: 'error', text: err instanceof Error ? err.message : 'Failed to add staff' });
    }
  };

  const handleSwitchPlan = async (tier: string) => {
    setBanner(null);
    try {
      await apiRequest('/api/v1/institute/plan', {
        method: 'POST',
        body: JSON.stringify({ plan: tier })
      });
      await refreshSession();
      setBanner({ type: 'success', text: `Switched subscription plan to ${tier.toUpperCase()}!` });
    } catch (err) {
      setBanner({ type: 'error', text: err instanceof Error ? err.message : 'Plan switch failed' });
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-slate-900">Institute Settings, Staff & Billing</h1>
        <p className="text-xs text-slate-500">
          Configure UPI payment links, WhatsApp rate limits, staff roles & subscription tier
        </p>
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

      <div className="grid lg:grid-cols-2 gap-6">
        {/* Institute Settings (Owner only editable) */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-4">
          <h2 className="font-bold text-slate-900 text-sm">Institute & Messaging Config</h2>
          <form onSubmit={handleSaveSettings} className="space-y-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Institute Name</label>
              <input
                type="text"
                disabled={!isOwner}
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm disabled:bg-slate-100"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">City</label>
                <input
                  type="text"
                  disabled={!isOwner}
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm disabled:bg-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  UPI ID (for reminder links)
                </label>
                <input
                  type="text"
                  disabled={!isOwner}
                  value={upiId}
                  onChange={(e) => setUpiId(e.target.value)}
                  placeholder="institute@okicici"
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm disabled:bg-slate-100"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Address</label>
              <input
                type="text"
                disabled={!isOwner}
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm disabled:bg-slate-100"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Overdue Grace Days
                </label>
                <input
                  type="number"
                  min={0}
                  max={60}
                  disabled={!isOwner}
                  value={overdueGraceDays}
                  onChange={(e) => setOverdueGraceDays(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm disabled:bg-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Daily WhatsApp Cap
                </label>
                <input
                  type="number"
                  min={10}
                  max={5000}
                  disabled={!isOwner}
                  value={whatsappDailyLimit}
                  onChange={(e) => setWhatsappDailyLimit(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm disabled:bg-slate-100"
                />
              </div>
            </div>
            {isOwner && (
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700"
              >
                Save Settings
              </button>
            )}
          </form>
        </div>

        {/* Staff Accounts */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-4">
          <div className="flex items-center gap-2 font-bold text-slate-900 text-sm">
            <Users className="h-4 w-4 text-blue-600" />
            Staff Accounts (Phone OTP Login)
          </div>

          <form onSubmit={handleAddStaff} className="grid grid-cols-1 sm:grid-cols-4 gap-2">
            <input
              type="text"
              placeholder="Name"
              value={newStaffName}
              onChange={(e) => setNewStaffName(e.target.value)}
              required
              className="px-3 py-2 border border-slate-300 rounded-xl text-xs"
            />
            <input
              type="tel"
              placeholder="10-digit phone"
              value={newStaffPhone}
              onChange={(e) => setNewStaffPhone(e.target.value)}
              required
              className="px-3 py-2 border border-slate-300 rounded-xl text-xs"
            />
            <select
              value={newStaffRole}
              onChange={(e) => setNewStaffRole(e.target.value as 'teacher' | 'admin')}
              className="px-3 py-2 border border-slate-300 rounded-xl text-xs bg-white"
            >
              <option value="teacher">Teacher</option>
              {isOwner && <option value="admin">Front Desk Admin</option>}
            </select>
            <button
              type="submit"
              className="px-3 py-2 rounded-xl bg-blue-600 text-white text-xs font-semibold inline-flex items-center justify-center gap-1"
            >
              <Plus className="h-3.5 w-3.5" />
              Add
            </button>
          </form>

          <div className="divide-y divide-slate-100">
            {staff.map((st) => (
              <div key={st.id} className="py-2.5 flex items-center justify-between text-xs">
                <div>
                  <div className="font-semibold text-slate-900">{st.name}</div>
                  <div className="text-slate-500">+91 {st.phone}</div>
                </div>
                <span className="px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700 font-semibold uppercase text-[10px]">
                  {st.role}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Subscription Plans (Owner only) */}
      {isOwner && (
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-4">
          <div>
            <h2 className="font-bold text-slate-900 text-sm">SaaS Subscription Tiers</h2>
            <p className="text-xs text-slate-500">
              Current Plan: <strong className="uppercase text-blue-800">{institute?.plan}</strong>
            </p>
          </div>
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {plans
              .filter((p) => p.tier !== 'trial')
              .map((p) => {
                const isCurrent = institute?.plan === p.tier;
                return (
                  <div
                    key={p.tier}
                    className={`rounded-xl border p-4 flex flex-col justify-between gap-3 ${
                      isCurrent ? 'border-blue-600 bg-blue-50/40' : 'border-slate-200'
                    }`}
                  >
                    <div>
                      <div className="font-bold text-slate-900 text-sm">{p.name}</div>
                      <div className="text-lg font-extrabold text-blue-900 mt-1">
                        {formatInr(p.priceMonthlyInr)}
                        <span className="text-xs font-normal text-slate-500">/mo</span>
                      </div>
                      <p className="text-xs text-slate-600 mt-2">{p.description}</p>
                    </div>
                    <button
                      onClick={() => void handleSwitchPlan(p.tier)}
                      disabled={isCurrent}
                      className={`w-full py-2 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1 ${
                        isCurrent
                          ? 'bg-emerald-100 text-emerald-800 cursor-default'
                          : 'bg-blue-600 hover:bg-blue-700 text-white'
                      }`}
                    >
                      {isCurrent && <Check className="h-3.5 w-3.5" />}
                      {isCurrent ? 'Active Plan' : 'Select Plan'}
                    </button>
                  </div>
                );
              })}
          </div>
        </div>
      )}

      {/* Owner Audit Log */}
      {isOwner && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 font-bold text-sm text-slate-900 flex items-center gap-2">
            <Shield className="h-4 w-4 text-slate-600" />
            Financial & Security Audit Log
          </div>
          <div className="divide-y divide-slate-100 max-h-64 overflow-y-auto">
            {auditLogs.map((l) => (
              <div key={l.id} className="p-3 text-xs flex items-center justify-between gap-2">
                <div>
                  <span className="font-mono font-semibold text-blue-900">{l.action}</span>{' '}
                  <span className="text-slate-500">
                    ({l.entityType}) {l.user ? `by ${l.user.name}` : ''}
                  </span>
                </div>
                <span className="text-[11px] text-slate-400">
                  {new Date(l.createdAt).toLocaleString('en-IN')}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
