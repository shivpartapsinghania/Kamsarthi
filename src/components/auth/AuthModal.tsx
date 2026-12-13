import React, { useState, useEffect } from 'react';
import { useAuth } from '../../context/AuthContext.tsx';
import { fetchDemoPersonas } from '../../services/api.ts';
import { KaamSaathiLogo } from '../brand/KaamSaathiLogo.tsx';
import {
  HardHat,
  Building2,
  ShieldCheck,
  Phone,
  CheckCircle2,
  Lock,
  Mail,
  LogOut,
  AlertTriangle,
  X,
} from 'lucide-react';

interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const AuthModal: React.FC<AuthModalProps> = ({ isOpen, onClose }) => {
  const {
    user,
    authStatus,
    switchActiveUser,
    loginWithEmailPassword,
    signupWithEmailPassword,
    sendPhoneOtp,
    verifyPhoneOtp,
    signOut,
    registerNewWorker,
    registerNewEmployer,
  } = useAuth();

  const demoAvailable = Boolean(authStatus?.demoModeEnabled);

  const [activeTab, setActiveTab] = useState<'signin' | 'signup' | 'profile_worker' | 'profile_employer' | 'demo'>(
    'signin'
  );
  const [signInMethod, setSignInMethod] = useState<'email' | 'otp'>('email');

  // Sign-In Email/Password state
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');

  // Phone OTP state
  const [otpPhone, setOtpPhone] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [otpCode, setOtpCode] = useState('');
  const [otpStatusMsg, setOtpStatusMsg] = useState<string | null>(null);

  // Signup Email/Password state
  const [sName, setSName] = useState('');
  const [sEmail, setSEmail] = useState('');
  const [sPassword, setSPassword] = useState('');
  const [sPhone, setSPhone] = useState('');
  const [sRole, setSRole] = useState<'worker' | 'employer'>('worker');
  const [sCity, setSCity] = useState('Bengaluru');

  // Worker Profile Form
  const [wName, setWName] = useState(user?.name || '');
  const [wPhone, setWPhone] = useState('');
  const [wOccupation, setWOccupation] = useState('Plumber');
  const [wCity, setWCity] = useState(user?.city || 'Bengaluru');
  const [wWage, setWWage] = useState(750);
  const [wExp, setWExp] = useState(5);

  // Employer Profile Form
  const [eName, setEName] = useState(user?.name || '');
  const [eCompany, setECompany] = useState('');
  const [ePhone, setEPhone] = useState('');
  const [eGstin, setEGstin] = useState('');
  const [eType, setEType] = useState('Contractor');

  // Dev-only personas fetched from backend (only if ENABLE_DEMO_MODE=true in dev)
  const [demoPersonas, setDemoPersonas] = useState<any[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setErrorMsg(null);
    setInfoMsg(null);
    if (user) {
      setWName(user.name);
      setWCity(user.city);
      setEName(user.name);
      setActiveTab(user.role === 'employer' ? 'profile_employer' : 'profile_worker');
    } else {
      setActiveTab('signin');
    }
    if (demoAvailable) {
      fetchDemoPersonas()
        .then((res) => setDemoPersonas(res.personas || []))
        .catch(() => setDemoPersonas([]));
    }
  }, [isOpen, user, demoAvailable]);

  if (!isOpen) return null;

  const handleSelectDemoUser = async (userId: string) => {
    setErrorMsg(null);
    setSubmitting(true);
    try {
      await switchActiveUser(userId);
      onClose();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to switch dev persona.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleEmailSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);
    setSubmitting(true);
    try {
      await loginWithEmailPassword(loginEmail.trim(), loginPassword);
      onClose();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Sign-in failed');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSendOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);
    setOtpStatusMsg(null);
    setSubmitting(true);
    try {
      const res = await sendPhoneOtp(otpPhone);
      setOtpSent(true);
      setOtpStatusMsg(res.message);
    } catch (err: any) {
      setErrorMsg(err?.message || 'OTP service unavailable');
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSubmitting(true);
    try {
      await verifyPhoneOtp(otpPhone, otpCode);
      onClose();
    } catch (err: any) {
      setErrorMsg(err?.message || 'OTP verification failed');
    } finally {
      setSubmitting(false);
    }
  };

  const handleEmailSignup = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);
    setSubmitting(true);
    try {
      const res = await signupWithEmailPassword({
        email: sEmail.trim(),
        password: sPassword,
        name: sName.trim(),
        role: sRole,
        phone: sPhone.trim(),
        city: sCity.trim() || 'Bengaluru',
        state: 'Karnataka',
      });
      if (res.requiresEmailConfirmation) {
        setInfoMsg(res.message || 'Verification email sent. Confirm your email before signing in.');
      } else {
        onClose();
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Registration failed');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveWorkerProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSubmitting(true);
    try {
      await registerNewWorker({
        name: wName,
        phone: wPhone,
        occupation: wOccupation,
        city: wCity,
        state: 'Karnataka',
        experienceYears: Number(wExp),
        expectedDailyWage: Number(wWage),
      });
      onClose();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to update worker profile');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveEmployerProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSubmitting(true);
    try {
      await registerNewEmployer({
        name: eName,
        companyName: eCompany,
        businessType: eType,
        phone: ePhone,
        gstin: eGstin || undefined,
        city: 'Bengaluru',
        state: 'Karnataka',
      });
      onClose();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to save employer profile');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSignOut = async () => {
    await signOut();
    setActiveTab('signin');
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
      <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-slate-200 space-y-4 max-h-[92vh] overflow-y-auto">
        {/* Header */}
        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
          <div className="flex items-center gap-3">
            <KaamSaathiLogo variant="icon" theme="light" size="md" />
            <div>
              <h3 className="font-extrabold text-base text-slate-900 font-display flex items-center gap-1.5">
                <Lock className="w-3.5 h-3.5 text-teal-600" />
                <span>KaamSaathi Account &amp; Access</span>
              </h3>
              <p className="text-xs text-slate-500">
                {user
                  ? `Signed in as ${user.name} (${user.role})`
                  : 'Sign in with verified Supabase credentials to access your records'}
              </p>
            </div>
          </div>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600 cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Signed-in Status Banner */}
        {user && (
          <div className="bg-teal-50/70 border border-teal-200 rounded-xl p-3 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 text-xs">
              {user.role === 'worker' ? (
                <HardHat className="w-5 h-5 text-amber-600 shrink-0" />
              ) : user.role === 'employer' ? (
                <Building2 className="w-5 h-5 text-teal-700 shrink-0" />
              ) : (
                <ShieldCheck className="w-5 h-5 text-indigo-600 shrink-0" />
              )}
              <div>
                <div className="font-bold text-slate-900">{user.name}</div>
                <div className="text-[11px] text-slate-600 font-mono">
                  Role: {user.role.toUpperCase()} · {user.phone}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={handleSignOut}
              className="flex items-center gap-1 px-2.5 py-1.5 bg-white hover:bg-rose-50 text-rose-700 border border-rose-200 rounded-lg text-xs font-semibold cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign Out</span>
            </button>
          </div>
        )}

        {/* Error / Info Alerts */}
        {errorMsg && (
          <div className="bg-rose-50 border border-rose-200 text-rose-800 rounded-xl p-3 text-xs flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}
        {infoMsg && (
          <div className="bg-emerald-50 border border-emerald-200 text-emerald-900 rounded-xl p-3 text-xs flex items-start gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
            <span>{infoMsg}</span>
          </div>
        )}

        {/* Tab switchers */}
        <div className="flex flex-wrap items-center bg-slate-100 rounded-xl p-1 border border-slate-200 gap-1">
          {!user ? (
            <>
              <button
                onClick={() => setActiveTab('signin')}
                className={`flex-1 py-1.5 px-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                  activeTab === 'signin' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                }`}
              >
                Sign In
              </button>
              <button
                onClick={() => setActiveTab('signup')}
                className={`flex-1 py-1.5 px-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                  activeTab === 'signup' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                }`}
              >
                Create Account
              </button>
            </>
          ) : (
            <>
              <button
                onClick={() => setActiveTab('profile_worker')}
                className={`flex-1 py-1.5 px-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                  activeTab === 'profile_worker' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                }`}
              >
                Worker Profile
              </button>
              <button
                onClick={() => setActiveTab('profile_employer')}
                className={`flex-1 py-1.5 px-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                  activeTab === 'profile_employer' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                }`}
              >
                Employer Profile
              </button>
            </>
          )}

          {demoAvailable && (
            <button
              onClick={() => setActiveTab('demo')}
              className={`flex-1 py-1.5 px-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                activeTab === 'demo' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              Dev Personas
            </button>
          )}
        </div>

        {/* Tab: Sign In (Email/Password or Real Phone OTP) */}
        {activeTab === 'signin' && !user && (
          <div className="space-y-3">
            <div className="flex items-center gap-2 text-xs">
              <button
                type="button"
                onClick={() => {
                  setSignInMethod('email');
                  setErrorMsg(null);
                }}
                className={`flex-1 py-1.5 rounded-lg border font-semibold flex items-center justify-center gap-1.5 cursor-pointer ${
                  signInMethod === 'email'
                    ? 'bg-teal-50 border-teal-500 text-teal-800'
                    : 'bg-slate-50 border-slate-200 text-slate-600'
                }`}
              >
                <Mail className="w-3.5 h-3.5" />
                <span>Email & Password</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setSignInMethod('otp');
                  setErrorMsg(null);
                }}
                className={`flex-1 py-1.5 rounded-lg border font-semibold flex items-center justify-center gap-1.5 cursor-pointer ${
                  signInMethod === 'otp'
                    ? 'bg-teal-50 border-teal-500 text-teal-800'
                    : 'bg-slate-50 border-slate-200 text-slate-600'
                }`}
              >
                <Phone className="w-3.5 h-3.5" />
                <span>Mobile OTP</span>
              </button>
            </div>

            {signInMethod === 'email' ? (
              <form onSubmit={handleEmailSignIn} className="space-y-3">
                {authStatus && !authStatus.supabaseConfigured && (
                  <div className="bg-amber-50 border border-amber-200 text-amber-900 rounded-xl p-2.5 text-[11px]">
                    Supabase Auth environment variables are not configured yet on this server. Set SUPABASE_URL and SUPABASE_ANON_KEY to enable live email/password authentication.
                  </div>
                )}
                <div>
                  <label className="text-xs font-medium text-slate-700 block mb-1">Email Address</label>
                  <input
                    type="email"
                    value={loginEmail}
                    onChange={(e) => setLoginEmail(e.target.value)}
                    placeholder="worker@example.com"
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm focus:ring-2 focus:ring-teal-500 focus:outline-none"
                    required
                  />
                </div>
                <div>
                  <label className="text-xs font-medium text-slate-700 block mb-1">Password</label>
                  <input
                    type="password"
                    value={loginPassword}
                    onChange={(e) => setLoginPassword(e.target.value)}
                    placeholder="Enter your password"
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm focus:ring-2 focus:ring-teal-500 focus:outline-none"
                    required
                  />
                </div>
                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-2.5 bg-teal-700 hover:bg-teal-800 disabled:opacity-50 text-white rounded-xl text-xs font-semibold transition-colors cursor-pointer shadow-xs"
                >
                  {submitting ? 'Signing In...' : 'Sign In Securely'}
                </button>
              </form>
            ) : (
              <div className="space-y-3">
                {authStatus && !authStatus.otpConfigured && (
                  <div className="bg-amber-50 border border-amber-200 text-amber-900 rounded-xl p-3 text-xs space-y-1">
                    <div className="font-bold">SMS OTP Setup Pending</div>
                    <p className="text-[11px] leading-relaxed">
                      SMS OTP provider is not configured on this server. Configure Supabase Phone Auth (Twilio / MSG91) and set <code className="font-mono">OTP_PROVIDER=supabase_phone</code> to send real verification codes. No simulated OTP codes are accepted.
                    </p>
                  </div>
                )}

                {!otpSent ? (
                  <form onSubmit={handleSendOtp} className="space-y-3">
                    <div>
                      <label className="text-xs font-medium text-slate-700 block mb-1">10-Digit Mobile Number</label>
                      <input
                        type="tel"
                        value={otpPhone}
                        onChange={(e) => setOtpPhone(e.target.value)}
                        placeholder="9876543210"
                        className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm font-mono focus:ring-2 focus:ring-teal-500 focus:outline-none"
                        required
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={submitting}
                      className="w-full py-2.5 bg-teal-700 hover:bg-teal-800 disabled:opacity-50 text-white rounded-xl text-xs font-semibold transition-colors cursor-pointer"
                    >
                      {submitting ? 'Sending OTP...' : 'Send Verification OTP'}
                    </button>
                  </form>
                ) : (
                  <form onSubmit={handleVerifyOtp} className="space-y-3 text-center">
                    <p className="text-xs text-slate-600">{otpStatusMsg}</p>
                    <input
                      type="text"
                      maxLength={6}
                      value={otpCode}
                      onChange={(e) => setOtpCode(e.target.value)}
                      placeholder="6-digit OTP"
                      className="w-40 mx-auto text-center font-mono tracking-widest text-lg font-bold py-2 border-2 border-teal-500 rounded-xl focus:outline-none"
                      required
                    />
                    <button
                      type="submit"
                      disabled={submitting}
                      className="w-full py-2.5 bg-teal-700 hover:bg-teal-800 disabled:opacity-50 text-white rounded-xl text-xs font-semibold cursor-pointer"
                    >
                      {submitting ? 'Verifying...' : 'Verify OTP & Sign In'}
                    </button>
                  </form>
                )}
              </div>
            )}
          </div>
        )}

        {/* Tab: Create Account (Supabase Auth SignUp) */}
        {activeTab === 'signup' && !user && (
          <form onSubmit={handleEmailSignup} className="space-y-3">
            <div>
              <label className="text-xs font-medium text-slate-700 block mb-1">Full Name</label>
              <input
                type="text"
                value={sName}
                onChange={(e) => setSName(e.target.value)}
                placeholder="e.g. Sunil Verma"
                className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm focus:ring-2 focus:ring-teal-500 focus:outline-none"
                required
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-medium text-slate-700 block mb-1">Account Role</label>
                <select
                  value={sRole}
                  onChange={(e) => setSRole(e.target.value === 'employer' ? 'employer' : 'worker')}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs font-medium focus:ring-2 focus:ring-teal-500"
                >
                  <option value="worker">Worker (श्रमिक)</option>
                  <option value="employer">Employer / Contractor</option>
                </select>
              </div>
              <div>
                <label className="text-xs font-medium text-slate-700 block mb-1">City</label>
                <input
                  type="text"
                  value={sCity}
                  onChange={(e) => setSCity(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm focus:ring-2 focus:ring-teal-500 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="text-xs font-medium text-slate-700 block mb-1">Email Address</label>
              <input
                type="email"
                value={sEmail}
                onChange={(e) => setSEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm focus:ring-2 focus:ring-teal-500 focus:outline-none"
                required
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-medium text-slate-700 block mb-1">Password (min 8 chars)</label>
                <input
                  type="password"
                  minLength={8}
                  value={sPassword}
                  onChange={(e) => setSPassword(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm focus:ring-2 focus:ring-teal-500 focus:outline-none"
                  required
                />
              </div>
              <div>
                <label className="text-xs font-medium text-slate-700 block mb-1">Mobile Number</label>
                <input
                  type="tel"
                  value={sPhone}
                  onChange={(e) => setSPhone(e.target.value)}
                  placeholder="9876543210"
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm font-mono focus:ring-2 focus:ring-teal-500 focus:outline-none"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-2.5 bg-teal-700 hover:bg-teal-800 disabled:opacity-50 text-white rounded-xl text-xs font-semibold transition-colors cursor-pointer shadow-xs"
            >
              {submitting ? 'Creating Account...' : 'Register Account'}
            </button>
          </form>
        )}

        {/* Tab: Signed-In Worker Onboarding / Update */}
        {activeTab === 'profile_worker' && user && (
          <form onSubmit={handleSaveWorkerProfile} className="space-y-3 pt-1">
            <div>
              <label className="text-xs font-medium text-slate-700 block mb-1">Full Name</label>
              <input
                type="text"
                value={wName}
                onChange={(e) => setWName(e.target.value)}
                placeholder="e.g. Sunil Verma"
                className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm focus:ring-2 focus:ring-teal-500 focus:outline-none"
                required
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-medium text-slate-700 block mb-1">Mobile Number (Optional Update)</label>
                <input
                  type="tel"
                  value={wPhone}
                  onChange={(e) => setWPhone(e.target.value)}
                  placeholder="9876543210"
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm font-mono focus:ring-2 focus:ring-teal-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="text-xs font-medium text-slate-700 block mb-1">Trade Occupation</label>
                <select
                  value={wOccupation}
                  onChange={(e) => setWOccupation(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs font-medium focus:ring-2 focus:ring-teal-500"
                >
                  <option value="Plumber">Plumber (नलसाज)</option>
                  <option value="Electrician">Electrician (बिजली मिस्त्री)</option>
                  <option value="Mason">Mason (राजमिस्त्री)</option>
                  <option value="Welder">Welder (वेल्डर)</option>
                  <option value="Carpenter">Carpenter (बढ़ई)</option>
                  <option value="Painter">Painter (पेंटर)</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-medium text-slate-700 block mb-1">Expected Daily Wage (₹)</label>
                <input
                  type="number"
                  value={wWage}
                  onChange={(e) => setWWage(Number(e.target.value))}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm font-mono focus:ring-2 focus:ring-teal-500 focus:outline-none"
                  required
                />
              </div>

              <div>
                <label className="text-xs font-medium text-slate-700 block mb-1">Experience (Years)</label>
                <input
                  type="number"
                  value={wExp}
                  onChange={(e) => setWExp(Number(e.target.value))}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm font-mono focus:ring-2 focus:ring-teal-500 focus:outline-none"
                  required
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-2.5 bg-teal-700 hover:bg-teal-800 disabled:opacity-50 text-white rounded-xl text-xs font-semibold transition-colors cursor-pointer shadow-xs"
            >
              {submitting ? 'Saving...' : 'Save Worker Profile'}
            </button>
          </form>
        )}

        {/* Tab: Signed-In Employer Onboarding / Update */}
        {activeTab === 'profile_employer' && user && (
          <form onSubmit={handleSaveEmployerProfile} className="space-y-3 pt-1">
            <div>
              <label className="text-xs font-medium text-slate-700 block mb-1">Company / Contractor Name</label>
              <input
                type="text"
                value={eCompany}
                onChange={(e) => setECompany(e.target.value)}
                placeholder="e.g. Modern Builders & Infra"
                className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm focus:ring-2 focus:ring-teal-500 focus:outline-none"
                required
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-medium text-slate-700 block mb-1">Contact Person Name</label>
                <input
                  type="text"
                  value={eName}
                  onChange={(e) => setEName(e.target.value)}
                  placeholder="e.g. Rajesh Singhal"
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm focus:ring-2 focus:ring-teal-500 focus:outline-none"
                  required
                />
              </div>

              <div>
                <label className="text-xs font-medium text-slate-700 block mb-1">Business Type</label>
                <select
                  value={eType}
                  onChange={(e) => setEType(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs font-medium focus:ring-2 focus:ring-teal-500"
                >
                  <option value="Contractor">Contractor (ठेकेदार)</option>
                  <option value="Construction Co">Construction Co</option>
                  <option value="Builder">Builder / Developer</option>
                  <option value="Small Enterprise">Small Enterprise</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-medium text-slate-700 block mb-1">Official Mobile</label>
                <input
                  type="tel"
                  value={ePhone}
                  onChange={(e) => setEPhone(e.target.value)}
                  placeholder="9876543210"
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm font-mono focus:ring-2 focus:ring-teal-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="text-xs font-medium text-slate-700 block mb-1">GSTIN (Optional / Recommended)</label>
                <input
                  type="text"
                  value={eGstin}
                  onChange={(e) => setEGstin(e.target.value)}
                  placeholder="29AAAAA0000A1Z5"
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm font-mono focus:ring-2 focus:ring-teal-500 focus:outline-none uppercase"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-2.5 bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white rounded-xl text-xs font-semibold transition-colors cursor-pointer shadow-xs"
            >
              {submitting ? 'Saving...' : 'Save Employer Profile'}
            </button>
          </form>
        )}

        {/* Tab: Dev-Only Persona Switcher (strictly hidden unless ENABLE_DEMO_MODE=true in non-production) */}
        {activeTab === 'demo' && demoAvailable && (
          <div className="space-y-3 pt-1">
            <p className="text-xs text-slate-500">
              Development mode is active (<code className="font-mono">ENABLE_DEMO_MODE=true</code>). Select a development fixture to issue a signed dev JWT:
            </p>

            <div className="space-y-2">
              {demoPersonas.map((u) => {
                const isCurrent = user?.id === u.id;

                return (
                  <button
                    key={u.id}
                    type="button"
                    disabled={submitting}
                    onClick={() => handleSelectDemoUser(u.id)}
                    className={`w-full text-left p-3.5 rounded-xl border transition-all cursor-pointer flex items-center justify-between ${
                      isCurrent
                        ? 'bg-teal-50/70 border-teal-500 ring-1 ring-teal-500 shadow-xs'
                        : 'bg-slate-50 hover:bg-slate-100 border-slate-200'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <div className="w-9 h-9 rounded-lg bg-white border border-slate-200 flex items-center justify-center shadow-xs">
                        {u.role === 'worker' ? (
                          <HardHat className="w-5 h-5 text-amber-600" />
                        ) : u.role === 'employer' ? (
                          <Building2 className="w-5 h-5 text-teal-600" />
                        ) : (
                          <ShieldCheck className="w-5 h-5 text-indigo-600" />
                        )}
                      </div>

                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-sm text-slate-900">{u.name}</span>
                          <span className="text-[10px] uppercase font-mono font-bold text-slate-500 bg-white border border-slate-200 px-1.5 py-0.2 rounded">
                            {u.role}
                          </span>
                        </div>
                        <span className="text-xs text-slate-500">
                          {u.city}, {u.state} · Masked: {u.phone}
                        </span>
                      </div>
                    </div>

                    {isCurrent && <span className="text-xs font-bold text-teal-700 font-mono">ACTIVE</span>}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
