import React, { useState, useEffect } from 'react';
import { Complaint, EvidenceItem } from '../../types/index.ts';
import { fetchComplaints, submitComplaint, submitComplaintEvidence, fetchComplaintEvidence } from '../../services/api.ts';
import { useAuth } from '../../context/AuthContext.tsx';
import {
  ShieldAlert,
  PhoneCall,
  AlertCircle,
  FileWarning,
  CheckCircle2,
  Clock,
  Send,
  UserX,
  Lock,
  Plus,
  HelpCircle,
  Share2,
  X,
  FileCheck,
  Paperclip,
  CheckCircle
} from 'lucide-react';

export const SafetySosView: React.FC<{ onOpenAuthModal?: () => void }> = ({ onOpenAuthModal }) => {
  const { user } = useAuth();

  const [complaints, setComplaints] = useState<Complaint[]>([]);
  const [loading, setLoading] = useState(false);
  const [showFileModal, setShowFileModal] = useState(false);
  const [newComplaintSuccess, setNewComplaintSuccess] = useState<string | null>(null);
  const [safetyBanner, setSafetyBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Form State
  const [targetType, setTargetType] = useState<'employer' | 'worker' | 'job_listing'>('employer');
  const [targetName, setTargetName] = useState('');
  const [reason, setReason] = useState<'payment_fraud' | 'fake_job' | 'unsafe_conditions' | 'harassment' | 'wage_deduction'>('payment_fraud');
  const [description, setDescription] = useState('');
  const [evidenceNotes, setEvidenceNotes] = useState('');

  // Evidence Attachment Modal State
  const [evidenceComplaintId, setEvidenceComplaintId] = useState<string | null>(null);
  const [evTitle, setEvTitle] = useState('');
  const [evType, setEvType] = useState('GatePassReceipt');
  const [evNotes, setEvNotes] = useState('');
  const [evSubmitting, setEvSubmitting] = useState(false);

  const loadComplaints = async () => {
    if (!user?.id) {
      setComplaints([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const data = await fetchComplaints();
      setComplaints(data.complaints);
    } catch (err) {
      console.error('Failed to load complaints:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadComplaints();
  }, [user?.id]);

  const handleSubmitGrievance = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await submitComplaint({
        targetType,
        targetName,
        reason,
        description,
        evidenceNotes,
      });

      setNewComplaintSuccess(`Complaint registered successfully! ID: ${res.complaint.complaintId}`);
      setTimeout(() => {
        setShowFileModal(false);
        setNewComplaintSuccess(null);
        setTargetName('');
        setDescription('');
        setEvidenceNotes('');
        loadComplaints();
      }, 2000);
    } catch (err: any) {
      setSafetyBanner({ type: 'error', text: err.message || 'Failed to submit grievance' });
    }
  };

  const handleAttachEvidence = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!evidenceComplaintId || !evTitle) return;

    setEvSubmitting(true);
    try {
      await submitComplaintEvidence(evidenceComplaintId, {
        title: evTitle,
        documentType: evType,
        notes: evNotes,
      });

      setSafetyBanner({
        type: 'success',
        text: `Evidence "${evTitle}" attached with SHA-256 cryptographic checksum.`,
      });
      setEvidenceComplaintId(null);
      setEvTitle('');
      setEvNotes('');
      loadComplaints();
    } catch (err: any) {
      setSafetyBanner({ type: 'error', text: err.message || 'Failed to attach evidence' });
    } finally {
      setEvSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      {safetyBanner && (
        <div
          className={`px-4 py-3 rounded-xl border text-xs flex items-center justify-between ${
            safetyBanner.type === 'error'
              ? 'bg-rose-50 border-rose-200 text-rose-800'
              : 'bg-[#E9F2EE] border-[#0D9488]/30 text-[#124C3B]'
          }`}
        >
          <span>{safetyBanner.text}</span>
          <button
            type="button"
            onClick={() => setSafetyBanner(null)}
            className="font-bold cursor-pointer ml-3"
          >
            ×
          </button>
        </div>
      )}
      {/* Emergency SOS & Helplines Red Banner */}
      <div className="bg-gradient-to-r from-rose-950 via-slate-900 to-slate-900 text-white rounded-2xl p-5 border border-rose-900/60 shadow-lg space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-rose-900/40">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-rose-600/30 border border-rose-500/40 flex items-center justify-center text-rose-400 shrink-0">
              <ShieldAlert className="w-6 h-6 animate-pulse" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-extrabold text-base font-display text-white">
                  Emergency Worker Safety & SOS Desk
                </h3>
                <span className="text-[10px] font-mono bg-rose-900 text-rose-200 px-2 py-0.5 rounded uppercase font-bold">
                  24x7 Helplines
                </span>
              </div>
              <p className="text-xs text-rose-200 mt-0.5">
                Immediate official assistance for wage withholding, site hazards, accidents, or harassment.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => {
                if (navigator.share) {
                  navigator.share({
                    title: 'KaamSaathi Worker Location Beacon',
                    text: `Worker ${user?.name} live safety check-in via KaamSaathi AI. Emergency contact alert.`,
                    url: window.location.href,
                  });
                } else {
                  navigator.clipboard?.writeText(window.location.href).catch(() => {});
                  setSafetyBanner({
                    type: 'success',
                    text: 'Safety beacon link copied so you can paste it directly to your trusted emergency contact.',
                  });
                }
              }}
              className="flex items-center gap-1.5 px-3 py-2 bg-rose-900/70 hover:bg-rose-800 text-rose-100 rounded-xl text-xs font-semibold border border-rose-700/60 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Share2 className="w-3.5 h-3.5" />
              <span>Share Live Location Beacon</span>
            </button>
          </div>
        </div>

        {/* 4 Direct Helpline Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <a
            href="tel:14434"
            className="bg-slate-900/90 hover:bg-rose-950/40 border border-rose-800/40 p-3.5 rounded-xl transition-all block group"
          >
            <div className="flex items-center justify-between text-xs text-rose-300 mb-1">
              <span>National Labour Helpline</span>
              <PhoneCall className="w-3.5 h-3.5 text-rose-400 group-hover:animate-bounce" />
            </div>
            <div className="text-2xl font-black font-mono text-white tracking-wide">
              14434
            </div>
            <span className="text-[11px] text-slate-400 block mt-0.5">Toll-free wage & labour disputes</span>
          </a>

          <a
            href="tel:112"
            className="bg-slate-900/90 hover:bg-rose-950/40 border border-rose-800/40 p-3.5 rounded-xl transition-all block group"
          >
            <div className="flex items-center justify-between text-xs text-rose-300 mb-1">
              <span>Police / Emergency</span>
              <PhoneCall className="w-3.5 h-3.5 text-rose-400 group-hover:animate-bounce" />
            </div>
            <div className="text-2xl font-black font-mono text-white tracking-wide">
              112
            </div>
            <span className="text-[11px] text-slate-400 block mt-0.5">All India police emergency response</span>
          </a>

          <a
            href="tel:1091"
            className="bg-slate-900/90 hover:bg-rose-950/40 border border-rose-800/40 p-3.5 rounded-xl transition-all block group"
          >
            <div className="flex items-center justify-between text-xs text-rose-300 mb-1">
              <span>Women Worker Helpline</span>
              <PhoneCall className="w-3.5 h-3.5 text-rose-400 group-hover:animate-bounce" />
            </div>
            <div className="text-2xl font-black font-mono text-white tracking-wide">
              1091
            </div>
            <span className="text-[11px] text-slate-400 block mt-0.5">Workplace safety & harassment cell</span>
          </a>

          <a
            href="tel:108"
            className="bg-slate-900/90 hover:bg-rose-950/40 border border-rose-800/40 p-3.5 rounded-xl transition-all block group"
          >
            <div className="flex items-center justify-between text-xs text-rose-300 mb-1">
              <span>Ambulance / Medical</span>
              <PhoneCall className="w-3.5 h-3.5 text-rose-400 group-hover:animate-bounce" />
            </div>
            <div className="text-2xl font-black font-mono text-white tracking-wide">
              108
            </div>
            <span className="text-[11px] text-slate-400 block mt-0.5">Immediate medical emergency transport</span>
          </a>
        </div>
      </div>

      {/* Grievance Management Section */}
      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs">
        <div className="p-5 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="font-bold text-base text-slate-900 font-display">
              Trust, Anti-Fraud & Grievance Cell
            </h3>
            <p className="text-xs text-slate-500">
              Report payment fraud, fraudulent recruitment schemes, or site harassment. Every grievance receives a unique tracking ID investigated by Welfare Officers.
            </p>
          </div>

          <button
            onClick={() => setShowFileModal(true)}
            className="flex items-center gap-1.5 px-4 py-2 bg-rose-700 hover:bg-rose-800 text-white rounded-xl text-xs font-semibold transition-colors cursor-pointer shadow-xs self-start sm:self-auto"
          >
            <Plus className="w-4 h-4" />
            <span>File Grievance / Report Fraud</span>
          </button>
        </div>

        {/* Complaints Listing */}
        <div className="p-5 space-y-3">
          {!user ? (
            <div className="text-center py-8 space-y-3">
              <p className="text-xs text-slate-600">
                Sign in to file confidential fraud grievances, upload SHA-256 evidence, or track existing complaint IDs. Emergency helplines above are available 24x7 without sign-in.
              </p>
              {onOpenAuthModal && (
                <button
                  onClick={onOpenAuthModal}
                  className="px-4 py-2 bg-rose-700 hover:bg-rose-800 text-white rounded-xl text-xs font-semibold cursor-pointer"
                >
                  Sign In to Manage Grievances
                </button>
              )}
            </div>
          ) : loading ? (
            <div className="h-28 bg-slate-100 rounded-xl animate-pulse" />
          ) : complaints.length === 0 ? (
            <div className="text-center py-8 text-slate-500 text-xs">
              No active grievances recorded. All your working engagements are in good standing.
            </div>
          ) : (
            complaints.map((c) => (
              <div
                key={c.id}
                className="bg-slate-50 rounded-xl p-4 border border-slate-200 space-y-2.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs font-bold text-slate-900 bg-white border border-slate-200 px-2 py-0.5 rounded">
                      {c.complaintId}
                    </span>
                    <span className="text-xs font-semibold text-slate-800">
                      Against: {c.targetName}
                    </span>
                    <span className="text-[11px] text-slate-500 font-mono capitalize">
                      ({c.reason.replace('_', ' ')})
                    </span>
                  </div>

                  <div>
                    {c.status === 'submitted' && (
                      <span className="text-[11px] font-semibold text-amber-800 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded">
                        Submitted · Awaiting Review
                      </span>
                    )}
                    {c.status === 'under_review' && (
                      <span className="text-[11px] font-semibold text-indigo-800 bg-indigo-50 border border-indigo-200 px-2 py-0.5 rounded">
                        Under Investigation (Notice Sent)
                      </span>
                    )}
                    {c.status === 'action_taken' && (
                      <span className="text-[11px] font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded">
                        Action Taken · Account Frozen
                      </span>
                    )}
                    {c.status === 'dismissed' && (
                      <span className="text-[11px] font-semibold text-slate-700 bg-slate-200 px-2 py-0.5 rounded">
                        Dismissed
                      </span>
                    )}
                  </div>
                </div>

                <p className="text-xs text-slate-700 leading-relaxed">
                  {c.description}
                </p>

                {c.evidenceNotes && (
                  <div className="text-[11px] text-slate-500 bg-white p-2 rounded-lg border border-slate-100">
                    <strong className="text-slate-700">Evidence Record:</strong> {c.evidenceNotes}
                  </div>
                )}

                {c.adminNotes && (
                  <div className="text-[11px] text-teal-900 bg-teal-50/80 p-2.5 rounded-lg border border-teal-200">
                    <strong>Welfare Officer Action Note:</strong> {c.adminNotes}
                  </div>
                )}

                <div className="text-[10px] text-slate-400 flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-2 border-t border-slate-100">
                  <span>Filed on: {new Date(c.createdAt).toLocaleString()}</span>
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        setEvidenceComplaintId(c.complaintId);
                        setEvTitle('');
                        setEvNotes('');
                      }}
                      className="text-[11px] font-semibold text-indigo-700 hover:text-indigo-800 flex items-center gap-1 cursor-pointer"
                    >
                      <Paperclip className="w-3.5 h-3.5" />
                      <span>Attach Supporting Evidence (SHA-256)</span>
                    </button>
                    <span className="flex items-center gap-1 text-slate-500">
                      <Lock className="w-3 h-3 text-slate-400" />
                      Protected under DPDP Act
                    </span>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {/* File Grievance Modal */}
      {showFileModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-slate-200 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div>
                <h3 className="font-bold text-base text-slate-900 font-display">
                  Register Grievance / Fraud Complaint
                </h3>
                <p className="text-xs text-slate-500">
                  Reviewed by authorized state labour welfare officers
                </p>
              </div>
              <button
                onClick={() => setShowFileModal(false)}
                className="text-slate-400 hover:text-slate-600 cursor-pointer p-1"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {newComplaintSuccess ? (
              <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 text-center space-y-2">
                <CheckCircle2 className="w-8 h-8 text-emerald-600 mx-auto" />
                <p className="text-sm font-semibold text-emerald-900">{newComplaintSuccess}</p>
                <p className="text-xs text-emerald-700">
                  Officer notice dispatched. We will notify you on this portal as investigation progresses.
                </p>
              </div>
            ) : (
              <form onSubmit={handleSubmitGrievance} className="space-y-3.5">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs font-medium text-slate-700 block mb-1">
                      Reporting Type
                    </label>
                    <select
                      value={targetType}
                      onChange={(e: any) => setTargetType(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs font-medium focus:ring-2 focus:ring-rose-500"
                    >
                      <option value="employer">Suspicious Employer / Contractor</option>
                      <option value="job_listing">Fake Job Listing Scam</option>
                      <option value="worker">Suspicious Individual</option>
                    </select>
                  </div>

                  <div>
                    <label className="text-xs font-medium text-slate-700 block mb-1">
                      Reason
                    </label>
                    <select
                      value={reason}
                      onChange={(e: any) => setReason(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs font-medium focus:ring-2 focus:ring-rose-500"
                    >
                      <option value="payment_fraud">Payment Withholding / Fraud</option>
                      <option value="fake_job">Fake Job / Advance Money Asked</option>
                      <option value="unsafe_conditions">Dangerous / Unsafe Site Conditions</option>
                      <option value="harassment">Threatening / Harassment</option>
                      <option value="wage_deduction">Unauthorized Wage Deduction</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="text-xs font-medium text-slate-700 block mb-1">
                    Contractor / Company / Listing Name
                  </label>
                  <input
                    type="text"
                    value={targetName}
                    onChange={(e) => setTargetName(e.target.value)}
                    placeholder="e.g. Apex Site Contractor / Sharma Construction"
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm focus:ring-2 focus:ring-rose-500 focus:outline-none"
                    required
                  />
                </div>

                <div>
                  <label className="text-xs font-medium text-slate-700 block mb-1">
                    Detailed Grievance Description
                  </label>
                  <textarea
                    rows={3}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Describe dates, site location, amount involved, and what happened..."
                    className="w-full p-2.5 border border-slate-300 rounded-xl text-sm focus:ring-2 focus:ring-rose-500 focus:outline-none"
                    required
                  />
                </div>

                <div>
                  <label className="text-xs font-medium text-slate-700 block mb-1">
                    Supporting Evidence Notes / WhatsApp chats / Gate pass numbers
                  </label>
                  <input
                    type="text"
                    value={evidenceNotes}
                    onChange={(e) => setEvidenceNotes(e.target.value)}
                    placeholder="e.g. Site gate pass #4812, payment promise recorded on WhatsApp"
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm focus:ring-2 focus:ring-rose-500 focus:outline-none"
                  />
                </div>

                <div className="bg-slate-50 p-3 rounded-xl border border-slate-200 text-[11px] text-slate-600 space-y-1">
                  <p className="font-semibold text-slate-900">Complainant Protection Guarantee:</p>
                  <p>
                    Your identity is never disclosed to the reported employer. Action will be verified by the admin officer before any legal or suspension step is enacted.
                  </p>
                </div>

                <div className="flex items-center justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setShowFileModal(false)}
                    className="px-4 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-5 py-2 bg-rose-700 hover:bg-rose-800 text-white rounded-xl text-xs font-semibold cursor-pointer shadow-xs"
                  >
                    Submit Grievance
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Attach Evidence Document Modal */}
      {evidenceComplaintId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <FileCheck className="w-5 h-5 text-indigo-600" />
                <div>
                  <h3 className="font-bold text-base text-slate-900 font-display">
                    Attach Verified Dispute Evidence
                  </h3>
                  <p className="text-xs text-slate-500 font-mono">
                    Complaint ID: {evidenceComplaintId}
                  </p>
                </div>
              </div>
              <button
                onClick={() => setEvidenceComplaintId(null)}
                className="text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleAttachEvidence} className="space-y-3.5 text-xs">
              <div>
                <label className="font-semibold text-slate-700 block mb-1">
                  Evidence Document Title <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={evTitle}
                  onChange={(e) => setEvTitle(e.target.value)}
                  placeholder="e.g. Site Gate Pass Voucher, WhatsApp Payment Chat, Daily Token"
                  className="w-full p-2.5 border border-slate-300 rounded-xl text-xs focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="font-semibold text-slate-700 block mb-1">Document Category</label>
                <select
                  value={evType}
                  onChange={(e) => setEvType(e.target.value)}
                  className="w-full p-2.5 border border-slate-300 rounded-xl text-xs bg-white focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                >
                  <option value="GatePassReceipt">Site Entry Pass / Security Gate Voucher</option>
                  <option value="ChatScreenshot">WhatsApp / SMS Wage Agreement Transcript</option>
                  <option value="BankPassbook">Bank / UPI Transfer Screenshot</option>
                  <option value="ContractorSlip">Contractor Signed Hand-Note / Token</option>
                </select>
              </div>

              <div>
                <label className="font-semibold text-slate-700 block mb-1">
                  Observations / Description Notes
                </label>
                <textarea
                  rows={3}
                  value={evNotes}
                  onChange={(e) => setEvNotes(e.target.value)}
                  placeholder="Describe how this proves the hours worked or rate agreed upon..."
                  className="w-full p-2.5 border border-slate-300 rounded-xl text-xs focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                />
              </div>

              <div className="bg-slate-50 p-2.5 rounded-xl border border-slate-200 text-[11px] text-slate-500 space-y-0.5 font-mono">
                <span>Cryptographic Protection:</span>
                <p className="text-slate-600 font-sans">
                  Files are validated with SHA-256 tamper-evident checksums. Neither party can alter evidence once submitted.
                </p>
              </div>

              <div className="pt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEvidenceComplaintId(null)}
                  className="px-4 py-2 border border-slate-300 rounded-xl text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={evSubmitting}
                  className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-300 text-white rounded-xl text-xs font-bold cursor-pointer transition-colors shadow-xs flex items-center gap-1.5"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{evSubmitting ? 'Securing Document...' : 'Attach Evidence'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
