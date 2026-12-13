import React, { useState } from 'react';
import { useAuth } from '../../context/AuthContext.tsx';
import { submitAccountAppeal } from '../../services/api.ts';
import { Scale, AlertTriangle, Send, CheckCircle, X, FileText, Shield } from 'lucide-react';

interface AppealModalProps {
  isOpen: boolean;
  onClose: () => void;
  onAppealSubmitted?: () => void;
}

export const AppealModal: React.FC<AppealModalProps> = ({ isOpen, onClose, onAppealSubmitted }) => {
  const { user } = useAuth();
  const [reason, setReason] = useState('Disputed delayed payment due to client billing milestone');
  const [statement, setStatement] = useState('');
  const [evidenceNotes, setEvidenceNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [successId, setSuccessId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!statement.trim()) {
      setErrorMsg('Please provide a detailed factual statement before submitting.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await submitAccountAppeal({
        reason,
        statement,
        evidenceNotes,
      });

      setSuccessId(res.appeal?.appealId || 'KS-APL-2026-SUBMITTED');
      if (onAppealSubmitted) onAppealSubmitted();
      setTimeout(() => {
        setSuccessId(null);
        onClose();
      }, 2500);
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to submit appeal');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
      <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-slate-200 space-y-4">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
          <div className="flex items-center gap-2">
            <div className="w-9 h-9 rounded-xl bg-amber-100 flex items-center justify-center text-amber-700">
              <Scale className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-bold text-base text-slate-900 font-display">
                Statutory Administrative Appeal
              </h3>
              <p className="text-xs text-slate-500 font-mono">
                KaamSaathi Human-in-the-Loop Due Process Policy
              </p>
            </div>
          </div>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600 cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>

        {successId ? (
          <div className="py-8 text-center space-y-2">
            <div className="w-12 h-12 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto">
              <CheckCircle className="w-7 h-7" />
            </div>
            <h4 className="font-bold text-base text-slate-900 font-display">Appeal Submitted Successfully</h4>
            <p className="text-xs text-slate-600">
              Reference ID: <strong className="font-mono text-indigo-700">{successId}</strong>
            </p>
            <p className="text-xs text-slate-500 max-w-sm mx-auto">
              Your statement has been routed to the State Welfare Inquest Officer for human review.
            </p>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-3.5 text-xs">
            {errorMsg && (
              <div className="p-3 bg-rose-50 border border-rose-200 text-rose-800 rounded-xl text-xs font-medium">
                {errorMsg}
              </div>
            )}
            <div className="p-3 bg-[#F8F8F2] rounded-xl border border-[#E7EBE5] flex items-start gap-2.5">
              <Shield className="w-4 h-4 text-[#0D9488] shrink-0 mt-0.5" />
              <p className="text-[#52605B] leading-relaxed text-[11px]">
                Under KaamSaathi AI safety policies, users are never banned based solely on automated predictions.
                Every suspension is reviewed by an authorized human officer. Provide complete factual details below.
              </p>
            </div>

            <div>
              <label className="font-semibold text-slate-700 block mb-1">Appeal Category / Reason</label>
              <select
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                className="w-full p-2.5 border border-slate-300 rounded-xl text-xs bg-white focus:ring-2 focus:ring-indigo-500 focus:outline-none"
              >
                <option value="Disputed delayed payment due to client billing milestone">
                  Disputed delayed payment due to client billing milestone
                </option>
                <option value="Payment already transferred to worker via cash/bank">
                  Payment already transferred to worker via cash/bank
                </option>
                <option value="Identity verification document clarification">
                  Identity verification document clarification
                </option>
                <option value="Misunderstanding of job requirements or scope">
                  Misunderstanding of job requirements or scope
                </option>
                <option value="Other factual dispute">Other factual dispute</option>
              </select>
            </div>

            <div>
              <label className="font-semibold text-slate-700 block mb-1">
                Factual Statement & Rebuttal <span className="text-rose-500">*</span>
              </label>
              <textarea
                required
                rows={4}
                value={statement}
                onChange={(e) => setStatement(e.target.value)}
                placeholder="Explain what transpired, dates of milestone completions, reasons for delay, or proof of payment..."
                className="w-full p-2.5 border border-slate-300 rounded-xl text-xs focus:ring-2 focus:ring-indigo-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="font-semibold text-slate-700 block mb-1">
                Supporting Documentation & Bank Transaction References (Optional)
              </label>
              <input
                type="text"
                value={evidenceNotes}
                onChange={(e) => setEvidenceNotes(e.target.value)}
                placeholder="e.g. Bank UTR number, contractor agreement date, gate attendance slips..."
                className="w-full p-2.5 border border-slate-300 rounded-xl text-xs focus:ring-2 focus:ring-indigo-500 focus:outline-none"
              />
            </div>

            <div className="pt-2 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 border border-slate-300 rounded-xl text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-300 text-white rounded-xl text-xs font-bold cursor-pointer transition-colors shadow-xs flex items-center gap-1.5"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{submitting ? 'Submitting...' : 'Submit Appeal to Officer'}</span>
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
