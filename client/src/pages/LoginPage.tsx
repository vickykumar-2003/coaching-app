import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  CalendarCheck,
  CheckCircle2,
  GraduationCap,
  IndianRupee,
  MessageCircle,
  Phone,
  ShieldCheck
} from 'lucide-react';
import { apiRequest } from '../lib/api';
import { useAuth } from '../context/AuthContext';

export function LoginPage() {
  const { verifyOtpAndLogin, signupInstitute } = useAuth();
  const navigate = useNavigate();

  const showDemoLogin = import.meta.env.VITE_ENABLE_DEMO_LOGIN === 'true';
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [phone, setPhone] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [otp, setOtp] = useState('');
  const [devOtpHint, setDevOtpHint] = useState<string | null>(null);

  const [instituteName, setInstituteName] = useState('');
  const [ownerName, setOwnerName] = useState('');
  const [email, setEmail] = useState('');
  const [city, setCity] = useState('');
  const [plan, setPlan] = useState<'trial' | 'basic' | 'standard' | 'premium'>('trial');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleRequestOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await apiRequest<{ message: string; devOtp?: string }>('/api/v1/auth/request-otp', {
        method: 'POST',
        body: JSON.stringify({ phone })
      });
      setOtpSent(true);
      if (res.devOtp) {
        setDevOtpHint(res.devOtp);
        setOtp(res.devOtp);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to send OTP');
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      await verifyOtpAndLogin(phone, otp);
      navigate('/');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid OTP');
    } finally {
      setLoading(false);
    }
  };

  const handleDemoLogin = async (demoPhone: string) => {
    setError(null);
    setLoading(true);
    try {
      const res = await apiRequest<{ devOtp?: string }>('/api/v1/auth/request-otp', {
        method: 'POST',
        body: JSON.stringify({ phone: demoPhone })
      });
      await verifyOtpAndLogin(demoPhone, res.devOtp || '123456');
      navigate('/');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Demo login failed');
    } finally {
      setLoading(false);
    }
  };

  const handleSignup = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      await signupInstitute({
        instituteName,
        ownerName,
        phone,
        email,
        city,
        plan
      });
      navigate('/');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Signup failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-950 via-blue-950 to-indigo-950 flex items-center justify-center p-4">
      <div className="max-w-5xl w-full grid lg:grid-cols-2 gap-8 items-center">
        {/* Left Coaching Showcase Panel */}
        <div className="hidden lg:flex flex-col text-white space-y-6 pr-6">
          <div className="inline-flex items-center gap-3 w-fit bg-white/10 border border-white/15 px-3.5 py-2 rounded-2xl">
            <div className="h-9 w-9 rounded-xl bg-blue-500 flex items-center justify-center">
              <GraduationCap className="h-5 w-5 text-white" />
            </div>
            <div>
              <div className="font-bold text-base leading-tight">VidyaDesk</div>
              <div className="text-[11px] text-blue-200">Built for Indian Coaching Institutes</div>
            </div>
          </div>

          <h1 className="text-3xl font-extrabold leading-tight tracking-tight">
            Replace paper registers with smart{' '}
            <span className="text-emerald-400">fees recovery</span> & 60-second attendance.
          </h1>
          <p className="text-blue-200/90 text-sm leading-relaxed">
            Every institute knows who has paid, who is present today, and which fees are overdue —
            with instant A5 PDF receipts and parent WhatsApp updates.
          </p>

          <div className="grid grid-cols-1 gap-3 pt-2">
            <div className="flex items-start gap-3 bg-white/5 border border-white/10 rounded-2xl p-3.5">
              <div className="p-2 rounded-xl bg-emerald-500/20 text-emerald-300 shrink-0">
                <IndianRupee className="h-4 w-4" />
              </div>
              <div>
                <div className="text-sm font-bold">Zero-Leak Fee Ledgers & A5 Receipts</div>
                <div className="text-xs text-blue-200/80">
                  Auto-installments, oldest-first allocation, and instant PDF receipts.
                </div>
              </div>
            </div>

            <div className="flex items-start gap-3 bg-white/5 border border-white/10 rounded-2xl p-3.5">
              <div className="p-2 rounded-xl bg-blue-500/20 text-blue-300 shrink-0">
                <CalendarCheck className="h-4 w-4" />
              </div>
              <div>
                <div className="text-sm font-bold">60-Second One-Tap Attendance</div>
                <div className="text-xs text-blue-200/80">
                  All students default Present; 10-minute grace window cancels mistaken alerts.
                </div>
              </div>
            </div>

            <div className="flex items-start gap-3 bg-white/5 border border-white/10 rounded-2xl p-3.5">
              <div className="p-2 rounded-xl bg-amber-500/20 text-amber-300 shrink-0">
                <MessageCircle className="h-4 w-4" />
              </div>
              <div>
                <div className="text-sm font-bold">Free 1-Click & Automated WhatsApp</div>
                <div className="text-xs text-blue-200/80">
                  Send Hindi-English reminders & receipts via free WhatsApp links or Cloud API.
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Right Login / Signup Card */}
        <div className="max-w-md w-full mx-auto space-y-5">
          <div className="lg:hidden text-center text-white space-y-2">
            <div className="inline-flex h-12 w-12 rounded-2xl bg-blue-600/90 border border-blue-400/40 items-center justify-center shadow-lg">
              <GraduationCap className="h-7 w-7 text-white" />
            </div>
            <h1 className="text-2xl font-bold tracking-tight">VidyaDesk</h1>
            <p className="text-blue-200 text-xs">
              Coaching Fees Recovery, 60-Sec Attendance & WhatsApp Automation
            </p>
          </div>

          <div className="bg-white rounded-3xl shadow-2xl p-6 space-y-5 border border-white/20">
            <div className="grid grid-cols-2 bg-slate-100 p-1 rounded-xl">
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setError(null);
                }}
                className={`py-2 text-sm font-semibold rounded-lg transition-all ${
                  mode === 'login' ? 'bg-white text-blue-900 shadow-sm' : 'text-slate-600'
                }`}
              >
                Staff OTP Login
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('signup');
                  setError(null);
                }}
                className={`py-2 text-sm font-semibold rounded-lg transition-all ${
                  mode === 'signup' ? 'bg-white text-blue-900 shadow-sm' : 'text-slate-600'
                }`}
              >
                New Institute
              </button>
            </div>

            {mode === 'login' ? (
              <>
                {!otpSent ? (
                  <form onSubmit={handleRequestOtp} className="space-y-4">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                        Registered Mobile Number (10 digits)
                      </label>
                      <div className="relative">
                        <Phone className="h-4 w-4 text-slate-400 absolute left-3 top-3" />
                        <input
                          type="tel"
                          value={phone}
                          onChange={(e) => setPhone(e.target.value)}
                          placeholder="Enter 10-digit mobile number"
                          required
                          className="w-full pl-9 pr-3 py-2.5 border border-slate-300 rounded-xl text-sm focus:ring-2 focus:ring-blue-500 outline-none"
                        />
                      </div>
                      <p className="text-[11px] text-slate-400 mt-1.5">
                        Owner, Front Desk Admin, and Teachers log in with their phone OTP.
                      </p>
                    </div>
                    <button
                      type="submit"
                      disabled={loading}
                      className="w-full py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-semibold text-sm flex items-center justify-center gap-2 disabled:opacity-50 shadow-sm transition-colors"
                    >
                      {loading ? 'Sending OTP...' : 'Send Phone OTP'}
                      <ArrowRight className="h-4 w-4" />
                    </button>
                  </form>
                ) : (
                  <form onSubmit={handleVerifyOtp} className="space-y-4">
                    <div className="bg-blue-50 border border-blue-200 rounded-xl p-3 text-xs text-blue-900">
                      OTP sent to <strong>+91 {phone}</strong>
                      {devOtpHint && (
                        <span className="block mt-1 text-blue-700">
                          Dev OTP: <strong>{devOtpHint}</strong>
                        </span>
                      )}
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                        Enter 6-Digit OTP
                      </label>
                      <input
                        type="text"
                        maxLength={6}
                        value={otp}
                        onChange={(e) => setOtp(e.target.value)}
                        placeholder="123456"
                        required
                        className="w-full px-3 py-2.5 border border-slate-300 rounded-xl text-center text-lg tracking-widest font-bold focus:ring-2 focus:ring-blue-500 outline-none"
                      />
                    </div>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => setOtpSent(false)}
                        className="px-4 py-2.5 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        Change Phone
                      </button>
                      <button
                        type="submit"
                        disabled={loading}
                        className="flex-1 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-semibold text-sm"
                      >
                        {loading ? 'Verifying...' : 'Verify & Login'}
                      </button>
                    </div>
                  </form>
                )}

                {showDemoLogin && (
                  <div className="pt-3 border-t border-slate-200 space-y-2">
                    <div className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider flex items-center gap-1">
                      <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
                      1-Tap Demo Institute Login (Apex Science Academy)
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      <button
                        type="button"
                        disabled={loading}
                        onClick={() => void handleDemoLogin('9876543210')}
                        className="py-2 px-2 rounded-lg bg-slate-100 hover:bg-blue-50 hover:text-blue-800 text-xs font-semibold text-slate-700 border border-slate-200"
                      >
                        Owner
                      </button>
                      <button
                        type="button"
                        disabled={loading}
                        onClick={() => void handleDemoLogin('9876543211')}
                        className="py-2 px-2 rounded-lg bg-slate-100 hover:bg-blue-50 hover:text-blue-800 text-xs font-semibold text-slate-700 border border-slate-200"
                      >
                        Front Desk
                      </button>
                      <button
                        type="button"
                        disabled={loading}
                        onClick={() => void handleDemoLogin('9876543212')}
                        className="py-2 px-2 rounded-lg bg-slate-100 hover:bg-blue-50 hover:text-blue-800 text-xs font-semibold text-slate-700 border border-slate-200"
                      >
                        Teacher
                      </button>
                    </div>
                  </div>
                )}
              </>
            ) : (
              <form onSubmit={handleSignup} className="space-y-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Institute Name *</label>
                  <input
                    type="text"
                    value={instituteName}
                    onChange={(e) => setInstituteName(e.target.value)}
                    placeholder="e.g. Bright Future Coaching"
                    required
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Owner Name *</label>
                    <input
                      type="text"
                      value={ownerName}
                      onChange={(e) => setOwnerName(e.target.value)}
                      placeholder="Full name"
                      required
                      className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">City</label>
                    <input
                      type="text"
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      placeholder="Kota / Pune"
                      className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Mobile (10-digit) *</label>
                    <input
                      type="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="98XXXXXXXX"
                      required
                      className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Email</label>
                    <input
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="owner@institute.in"
                      className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Starting Plan</label>
                  <select
                    value={plan}
                    onChange={(e) => setPlan(e.target.value as typeof plan)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm bg-white"
                  >
                    <option value="trial">14-Day Free Trial (100 WhatsApp msgs free)</option>
                    <option value="basic">Basic — Rs 3,000/mo (Up to 50 students)</option>
                    <option value="standard">Standard — Rs 5,000/mo (Up to 150 students + Excel)</option>
                    <option value="premium">Premium — Rs 10,000/mo (Up to 400 students)</option>
                  </select>
                </div>
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-sm flex items-center justify-center gap-2 shadow-sm"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  {loading ? 'Creating Institute...' : 'Start 14-Day Free Trial'}
                </button>
              </form>
            )}

            {error && (
              <div className="text-xs bg-red-50 text-red-700 border border-red-200 rounded-xl p-3">
                {error}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
