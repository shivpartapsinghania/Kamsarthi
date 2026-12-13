import React, { useState, useEffect, useRef } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import {
  QrCode,
  Copy,
  Check,
  Download,
  ExternalLink,
  IndianRupee,
  AlertCircle,
  CheckCircle2,
  ShieldCheck,
  RefreshCw,
  WifiOff,
  Clock,
  ScanLine,
} from 'lucide-react';
import { loadCachedUpiQr, saveCachedUpiQr } from '../../lib/offlineSyncDb.ts';

const UPI_VPA_REGEX = /^[a-zA-Z0-9._-]{2,256}@[a-zA-Z0-9]{2,64}$/;
const UPI_HANDLE_CHIPS = ['@okaxis', '@oksbi', '@okicici', '@ybl', '@paytm', '@upi'];

export type SettlementStage = 'pending_settlement' | 'qr_scanned_by_payer' | 'acknowledged';
export type DisplayCurrencyCode = 'INR' | 'USD' | 'AED' | 'SGD';

const FX_REFERENCE_RATES: Record<DisplayCurrencyCode, { symbol: string; rateFromInr: number; label: string }> = {
  INR: { symbol: '₹', rateFromInr: 1, label: 'INR (Primary)' },
  USD: { symbol: '$', rateFromInr: 0.0119, label: 'USD (Ref)' },
  AED: { symbol: 'AED ', rateFromInr: 0.0437, label: 'AED (Ref)' },
  SGD: { symbol: 'S$', rateFromInr: 0.016, label: 'SGD (Ref)' },
};

export function isValidUpiId(vpa: string): boolean {
  return UPI_VPA_REGEX.test(vpa.trim());
}

export function buildUpiPaymentUri(params: {
  vpa: string;
  payeeName: string;
  amount: number;
  note?: string;
  transactionRef?: string;
}): string {
  const pa = params.vpa.trim();
  const pn = (params.payeeName || 'KaamSaathi Worker').trim().slice(0, 60);
  const am = Number(params.amount);
  const tn = (params.note || 'KaamSaathi Wage Payment').trim().slice(0, 50);
  const tr = (params.transactionRef || `KS${Date.now()}`).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 35);

  const query = [
    `pa=${encodeURIComponent(pa)}`,
    `pn=${encodeURIComponent(pn)}`,
    `am=${am.toFixed(2)}`,
    `cu=INR`,
    `tn=${encodeURIComponent(tn)}`,
    `tr=${encodeURIComponent(tr)}`,
  ].join('&');

  return `upi://pay?${query}`;
}

interface UpiQrPaymentPanelProps {
  userId: string;
  defaultPayeeName: string;
  defaultAmount: number;
  maxAmount?: number;
  defaultNote: string;
  subtitle?: string;
  transactionRef?: string;
  onConfirmReceived?: (amount: number, upiId: string, txRef: string) => Promise<void>;
  confirmSubmitting?: boolean;
}

export const UpiQrPaymentPanel: React.FC<UpiQrPaymentPanelProps> = ({
  userId,
  defaultPayeeName,
  defaultAmount,
  maxAmount,
  defaultNote,
  subtitle,
  transactionRef,
  onConfirmReceived,
  confirmSubmitting = false,
}) => {
  const storageKey = `kaamsaathi_upi_vpa_${userId}`;

  const [upiId, setUpiId] = useState<string>(() => {
    if (typeof window === 'undefined') return '';
    try {
      return window.localStorage.getItem(storageKey) || '';
    } catch {
      return '';
    }
  });
  const [payeeName, setPayeeName] = useState<string>(defaultPayeeName || 'Worker');
  const [amount, setAmount] = useState<number>(defaultAmount > 0 ? defaultAmount : 0);
  const [displayCurrency, setDisplayCurrency] = useState<DisplayCurrencyCode>('INR');
  const [note, setNote] = useState<string>(defaultNote.slice(0, 50));
  const [txRef, setTxRef] = useState<string>(
    () =>
      transactionRef ||
      `KS${Date.now().toString(36).toUpperCase()}${Math.random().toString(36).slice(2, 6).toUpperCase()}`
  );
  const [settlementStage, setSettlementStage] = useState<SettlementStage>('pending_settlement');
  const [isOffline, setIsOffline] = useState<boolean>(
    typeof navigator !== 'undefined' ? !navigator.onLine : false
  );
  const [offlineCachedAt, setOfflineCachedAt] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [isGeneratingQr, setIsGeneratingQr] = useState(false);
  const qrContainerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onOnline = () => setIsOffline(false);
    const onOffline = () => setIsOffline(true);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  // Hydrate offline UPI QR cache from IndexedDB when available
  useEffect(() => {
    let active = true;
    loadCachedUpiQr(userId)
      .then((cached) => {
        if (!active || !cached) return;
        setOfflineCachedAt(cached.generatedAt);
        if (!upiId && cached.upiId) {
          setUpiId(cached.upiId);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [userId]);

  useEffect(() => {
    setAmount(defaultAmount > 0 ? defaultAmount : 0);
  }, [defaultAmount]);

  useEffect(() => {
    setNote(defaultNote.slice(0, 50));
  }, [defaultNote]);

  const handleUpiChange = (value: string) => {
    setUpiId(value);
    setLocalError(null);
    setSettlementStage('pending_settlement');
    if (typeof window !== 'undefined') {
      try {
        if (value.trim()) {
          window.localStorage.setItem(storageKey, value.trim());
        } else {
          window.localStorage.removeItem(storageKey);
        }
      } catch {
        // ignore storage quota errors
      }
    }
  };

  const applyHandleSuffix = (suffix: string) => {
    const trimmed = upiId.trim();
    const prefix = trimmed.includes('@') ? trimmed.split('@')[0] : trimmed;
    const next = `${prefix}${suffix}`;
    handleUpiChange(next);
  };

  const effectiveMax = maxAmount && maxAmount > 0 ? Math.min(maxAmount, 100000) : 100000;
  const vpaValid = isValidUpiId(upiId);
  const amountValidationError = !Number.isFinite(amount) || amount <= 0
    ? 'Enter a valid amount greater than ₹0.'
    : amount > effectiveMax
    ? `Amount cannot exceed ₹${effectiveMax.toLocaleString('en-IN')}.`
    : null;
  const amountValid = amountValidationError === null;
  const canRenderQr = vpaValid && amountValid;

  const upiUri = canRenderQr
    ? buildUpiPaymentUri({
        vpa: upiId,
        payeeName,
        amount,
        note,
        transactionRef: txRef,
      })
    : '';

  useEffect(() => {
    if (!canRenderQr || !upiUri) {
      setIsGeneratingQr(false);
      return;
    }

    const generatedAt = new Date().toISOString();
    setOfflineCachedAt(generatedAt);
    void saveCachedUpiQr({
      cacheKey: userId,
      upiId: upiId.trim(),
      payeeName: payeeName.trim(),
      amount: amount.toFixed(2),
      currencyDisplay: displayCurrency,
      note: note.trim(),
      settlementState: settlementStage,
      upiUri,
      generatedAt,
    }).catch(() => {});

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    if (prefersReducedMotion) {
      setIsGeneratingQr(false);
      return;
    }

    setIsGeneratingQr(true);
    const timer = window.setTimeout(() => {
      setIsGeneratingQr(false);
    }, 220);

    return () => window.clearTimeout(timer);
  }, [canRenderQr, upiUri]);

  const handleRegenerateQr = () => {
    const nextRef = `KS${Date.now().toString(36).toUpperCase()}${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
    setTxRef(nextRef);
    setSettlementStage('pending_settlement');
    setCopied(false);
  };

  const handleCopyUri = async () => {
    if (!upiUri || !navigator?.clipboard) return;
    try {
      await navigator.clipboard.writeText(upiUri);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setLocalError('Clipboard unavailable in this browser. Please scan the QR directly.');
    }
  };

  const handleDownloadQrPng = () => {
    const svgEl = qrContainerRef.current?.querySelector('svg');
    if (!svgEl || !canRenderQr) return;

    const svgData = new XMLSerializer().serializeToString(svgEl);
    const svgBlob = new Blob([svgData], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(svgBlob);

    const img = new Image();
    img.onload = () => {
      const width = 420;
      const height = 520;
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        URL.revokeObjectURL(url);
        return;
      }

      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, width, height);

      ctx.fillStyle = '#124C3B';
      ctx.fillRect(0, 0, width, 64);

      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 18px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('KaamSaathi AI · Instant UPI Wage QR', width / 2, 38);

      const qrSize = 270;
      ctx.drawImage(img, (width - qrSize) / 2, 86, qrSize, qrSize);

      ctx.fillStyle = '#0f172a';
      ctx.font = 'bold 26px monospace';
      ctx.fillText(`₹${amount.toLocaleString('en-IN')}`, width / 2, 396);

      ctx.fillStyle = '#334155';
      ctx.font = '600 14px sans-serif';
      ctx.fillText(payeeName.slice(0, 36), width / 2, 424);

      ctx.fillStyle = '#475569';
      ctx.font = '13px monospace';
      ctx.fillText(upiId.trim(), width / 2, 448);

      ctx.fillStyle = '#64748b';
      ctx.font = '11px monospace';
      ctx.fillText(`Ref: ${txRef}`, width / 2, 474);
      ctx.fillText('Scan with GPay, PhonePe, Paytm or BHIM', width / 2, 498);

      const pngUrl = canvas.toDataURL('image/png');
      const a = document.createElement('a');
      a.href = pngUrl;
      a.download = `KaamSaathi_UPI_QR_${txRef}.png`;
      a.click();
      URL.revokeObjectURL(url);
    };
    img.src = url;
  };

  const handleMarkReceived = async () => {
    if (!onConfirmReceived || !canRenderQr || confirmSubmitting) return;
    setLocalError(null);
    try {
      await onConfirmReceived(amount, upiId.trim(), txRef);
      setSettlementStage('acknowledged');
    } catch (err: any) {
      setLocalError(err?.message || 'Failed to record payment');
    }
  };

  const formattedInr = new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2,
  }).format(Number.isFinite(amount) ? Math.max(0, amount) : 0);

  const fxMeta = FX_REFERENCE_RATES[displayCurrency];
  const convertedRefValue =
    displayCurrency === 'INR'
      ? null
      : `${fxMeta.symbol}${(Math.max(0, amount) * fxMeta.rateFromInr).toFixed(2)} approx. reference`;

  return (
    <div className="space-y-3.5">
      {subtitle && (
        <p className="text-xs text-[#52605B] bg-[#F8F8F2] border border-[#E7EBE5] rounded-xl px-3 py-2">
          {subtitle}
        </p>
      )}

      {isOffline && (
        <div className="p-2.5 rounded-xl bg-[#202B28] text-[#F8F8F2] text-xs flex items-center gap-2">
          <WifiOff className="w-3.5 h-3.5 text-[#F2B544] shrink-0" />
          <span>
            Offline site mode: UPI QR generation &amp; local IndexedDB cache work cleanly without internet.
          </span>
        </div>
      )}

      {/* Explicit Settlement Confirmation Stepper */}
      <div className="grid grid-cols-3 gap-1.5 bg-[#F8F8F2] border border-[#E7EBE5] p-1.5 rounded-xl text-[10px] font-semibold">
        <div
          className={`flex items-center justify-center gap-1 py-1.5 px-2 rounded-lg transition-colors ${
            settlementStage === 'pending_settlement'
              ? 'bg-amber-50 text-amber-900 border border-amber-200'
              : 'text-[#52605B]'
          }`}
        >
          <Clock className="w-3 h-3 shrink-0" />
          <span className="truncate">Pending Settlement</span>
        </div>
        <button
          type="button"
          disabled={!canRenderQr}
          onClick={() => setSettlementStage('qr_scanned_by_payer')}
          className={`flex items-center justify-center gap-1 py-1.5 px-2 rounded-lg transition-colors cursor-pointer disabled:opacity-50 ${
            settlementStage === 'qr_scanned_by_payer'
              ? 'bg-teal-50 text-teal-900 border border-teal-200'
              : 'text-[#52605B] hover:bg-white'
          }`}
          title="Tap when employer scans your QR code"
        >
          <ScanLine className="w-3 h-3 shrink-0" />
          <span className="truncate">QR Scanned</span>
        </button>
        <div
          className={`flex items-center justify-center gap-1 py-1.5 px-2 rounded-lg transition-colors ${
            settlementStage === 'acknowledged'
              ? 'bg-emerald-50 text-emerald-900 border border-emerald-200'
              : 'text-[#52605B]'
          }`}
        >
          <CheckCircle2 className="w-3 h-3 shrink-0" />
          <span className="truncate">Acknowledged</span>
        </div>
      </div>

      {/* UPI ID (VPA) */}
      <div>
        <label className="text-xs font-medium text-[#202B28] block mb-1">
          Your UPI ID (GPay / PhonePe / Paytm / BHIM)
        </label>
        <input
          type="text"
          value={upiId}
          onChange={(e) => handleUpiChange(e.target.value)}
          placeholder="e.g. 9876543210@ybl or name@oksbi"
          className="w-full px-3 py-2 border border-[#E7EBE5] rounded-xl text-sm font-mono focus:ring-2 focus:ring-[#0D9488] focus:outline-none"
          required
        />
        <div className="flex flex-wrap items-center gap-1 mt-1.5">
          <span className="text-[10px] text-[#52605B] mr-0.5">Quick suffix:</span>
          {UPI_HANDLE_CHIPS.map((suffix) => (
            <button
              key={suffix}
              type="button"
              onClick={() => applyHandleSuffix(suffix)}
              className="px-1.5 py-0.5 text-[10px] font-mono bg-[#F8F8F2] hover:bg-[#E9F2EE] text-[#202B28] hover:text-[#124C3B] border border-[#E7EBE5] hover:border-[#0D9488]/40 rounded cursor-pointer transition-colors"
            >
              {suffix}
            </button>
          ))}
        </div>
        {upiId.trim().length > 0 && !vpaValid && (
          <p className="text-[11px] text-rose-700 mt-1 flex items-center gap-1">
            <AlertCircle className="w-3 h-3 shrink-0" />
            <span>Enter a valid UPI ID (example: worker@okaxis or 9876543210@ybl).</span>
          </p>
        )}
      </div>

      {/* Payee Name + Amount + Display Currency */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label className="text-xs font-medium text-[#202B28] block mb-1">Account Holder Name</label>
          <input
            type="text"
            value={payeeName}
            onChange={(e) => setPayeeName(e.target.value)}
            placeholder="Your registered name"
            className="w-full px-3 py-2 border border-[#E7EBE5] rounded-xl text-sm focus:ring-2 focus:ring-[#0D9488] focus:outline-none"
          />
        </div>

        <div>
          <div className="flex items-center justify-between mb-1">
            <label className="text-xs font-medium text-[#202B28]">Request Amount (INR)</label>
            <select
              aria-label="Reference display currency"
              value={displayCurrency}
              onChange={(e) => setDisplayCurrency(e.target.value as DisplayCurrencyCode)}
              className="text-[10px] font-mono bg-[#F8F8F2] border border-[#E7EBE5] rounded px-1.5 py-0.5 text-[#124C3B]"
            >
              {Object.entries(FX_REFERENCE_RATES).map(([code, meta]) => (
                <option key={code} value={code}>
                  {meta.label}
                </option>
              ))}
            </select>
          </div>
          <div className="relative">
            <IndianRupee className="w-3.5 h-3.5 text-[#52605B] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="number"
              min={1}
              max={effectiveMax}
              step="1"
              value={amount || ''}
              onChange={(e) => {
                setAmount(Number(e.target.value));
                setSettlementStage('pending_settlement');
              }}
              className="w-full pl-8 pr-3 py-2 border border-[#E7EBE5] rounded-xl text-sm font-mono font-bold text-[#124C3B] focus:ring-2 focus:ring-[#0D9488] focus:outline-none"
              required
            />
          </div>
          <div className="flex items-center justify-between text-[11px] mt-0.5 min-h-[16px]">
            {amountValidationError ? (
              <span className="text-rose-700 font-medium">{amountValidationError}</span>
            ) : maxAmount !== undefined ? (
              <span className="text-[#52605B]">Max balance: ₹{maxAmount.toLocaleString('en-IN')}</span>
            ) : (
              <span className="text-[#52605B]">NPCI limit: ₹1,00,000</span>
            )}
            {convertedRefValue && <span className="font-mono text-[#0D9488]">{convertedRefValue}</span>}
          </div>
        </div>
      </div>

      {/* Note */}
      <div>
        <label className="text-xs font-medium text-[#202B28] block mb-1">Payment Remark (Shown in Employer UPI App)</label>
        <input
          type="text"
          maxLength={50}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="e.g. Daily wage payment"
          className="w-full px-3 py-2 border border-[#E7EBE5] rounded-xl text-xs focus:ring-2 focus:ring-[#0D9488] focus:outline-none"
        />
      </div>

      {localError && (
        <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center gap-1.5">
          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
          <span>{localError}</span>
        </div>
      )}

      {/* Fixed-height Scannable QR Display Container (Zero CLS) */}
      {canRenderQr ? (
        <div className="ks-qr-fade-in bg-[#F8F8F2] border border-[#E7EBE5] rounded-2xl p-4 flex flex-col items-center text-center space-y-3">
          <div className="flex items-center justify-between w-full text-[11px] text-[#52605B] px-1 gap-2">
            <span className="font-semibold text-[#124C3B] flex items-center gap-1 whitespace-nowrap">
              <ShieldCheck className="w-3.5 h-3.5 text-[#0D9488]" /> NPCI UPI Standard QR
            </span>
            <div className="flex items-center gap-2">
              <span className="font-mono text-[#52605B]">Ref: {txRef}</span>
              <button
                type="button"
                onClick={handleRegenerateQr}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white hover:bg-[#E9F2EE] border border-[#E7EBE5] text-[10px] font-semibold text-[#124C3B] cursor-pointer transition-colors whitespace-nowrap"
                title="Generate a fresh transaction reference QR"
              >
                <RefreshCw className={`w-3 h-3 ${isGeneratingQr ? 'animate-spin motion-reduce:animate-none' : ''}`} />
                <span>New QR</span>
              </button>
            </div>
          </div>

          <div
            ref={qrContainerRef}
            className="bg-white p-3.5 rounded-2xl border border-[#E7EBE5] shadow-xs w-[216px] h-[216px] flex items-center justify-center relative shrink-0"
          >
            {isGeneratingQr ? (
              <div
                className="w-[184px] h-[184px] rounded-xl bg-[#F8F8F2] border border-[#E7EBE5] ks-qr-pulse flex flex-col items-center justify-center gap-2.5 p-4"
                role="status"
                aria-label="Generating payment QR code"
              >
                <div className="grid grid-cols-2 gap-3 w-16 h-16 opacity-60">
                  <div className="rounded-md border-2 border-[#124C3B]/40 bg-[#0D9488]/10" />
                  <div className="rounded-md border-2 border-[#124C3B]/40 bg-[#0D9488]/10" />
                  <div className="rounded-md border-2 border-[#124C3B]/40 bg-[#0D9488]/10" />
                  <div className="rounded-md bg-[#124C3B]/25" />
                </div>
                <span className="text-[11px] font-medium text-[#124C3B]">Preparing UPI QR...</span>
              </div>
            ) : (
              <div key={upiUri} className="ks-qr-fade-in">
                <QRCodeSVG
                  value={upiUri}
                  size={184}
                  level="M"
                  bgColor="#ffffff"
                  fgColor="#124C3B"
                  marginSize={1}
                />
              </div>
            )}
          </div>

          <div className="space-y-0.5">
            <div className="text-lg font-black font-mono text-[#124C3B] tabular-nums">
              {formattedInr}
            </div>
            {convertedRefValue && (
              <div className="text-[11px] font-mono text-[#0D9488]">{convertedRefValue} (NPCI executes in INR)</div>
            )}
            <div className="text-xs font-semibold text-[#202B28]">{payeeName}</div>
            <div className="text-[11px] font-mono text-[#124C3B] bg-[#E9F2EE] border border-[#0D9488]/25 px-2 py-0.5 rounded inline-block">
              {upiId.trim()}
            </div>
            {offlineCachedAt && (
              <p className="text-[10px] text-[#52605B] font-mono">
                Cached locally for offline scanning
              </p>
            )}
          </div>

          {/* Utility Actions */}
          <div className="flex flex-wrap items-center justify-center gap-2 w-full pt-1">
            <button
              type="button"
              onClick={handleCopyUri}
              disabled={isGeneratingQr}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-white hover:bg-[#EFF0E8] disabled:opacity-50 border border-[#E7EBE5] rounded-xl text-xs font-semibold text-[#202B28] cursor-pointer transition-colors"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? 'UPI Link Copied' : 'Copy UPI Link'}</span>
            </button>

            <button
              type="button"
              onClick={handleDownloadQrPng}
              disabled={isGeneratingQr}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-white hover:bg-[#EFF0E8] disabled:opacity-50 border border-[#E7EBE5] rounded-xl text-xs font-semibold text-[#202B28] cursor-pointer transition-colors"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Save QR Image</span>
            </button>

            <a
              href={upiUri}
              onClick={() => setSettlementStage('qr_scanned_by_payer')}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-[#E9F2EE] hover:bg-[#DCEBE4] border border-[#0D9488]/25 rounded-xl text-xs font-semibold text-[#124C3B] transition-colors"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>Open UPI App</span>
            </a>
          </div>

          {settlementStage === 'qr_scanned_by_payer' && onConfirmReceived && (
            <div className="w-full px-3 py-2 rounded-xl bg-teal-50 border border-teal-200 text-[11px] text-teal-900 font-medium">
              QR marked as scanned. Verify the bank SMS or UPI notification, then confirm below to update the ledger.
            </div>
          )}

          {/* Settlement Confirmation Action */}
          {onConfirmReceived && (
            <div className="w-full pt-2 border-t border-[#E7EBE5] space-y-1.5">
              <button
                type="button"
                onClick={handleMarkReceived}
                disabled={confirmSubmitting || settlementStage === 'acknowledged'}
                className="w-full py-2.5 px-4 bg-[#124C3B] hover:bg-[#0C362A] disabled:opacity-55 text-white rounded-xl text-xs font-semibold cursor-pointer shadow-xs flex items-center justify-center gap-1.5 transition-colors"
              >
                <CheckCircle2 className="w-4 h-4 text-[#F2B544]" />
                <span>
                  {settlementStage === 'acknowledged'
                    ? 'Payment Acknowledged in Diary'
                    : confirmSubmitting
                    ? 'Recording Payment...'
                    : `Payment Credited? Acknowledge ${formattedInr} in Diary`}
                </span>
              </button>
              <p className="text-[10px] text-[#52605B] leading-snug">
                Tap only after seeing the credited payment in your UPI app. Saved as worker self-reported until employer verification.
              </p>
            </div>
          )}
        </div>
      ) : (
        <div className="bg-[#F8F8F2] border border-dashed border-[#E7EBE5] rounded-2xl p-6 min-h-[216px] flex flex-col items-center justify-center text-center space-y-2">
          <QrCode className="w-8 h-8 text-[#52605B] mx-auto" />
          <p className="text-xs font-medium text-[#202B28]">
            Enter your valid UPI ID and positive amount to generate your instant payment QR code.
          </p>
          <p className="text-[11px] text-[#52605B]">
            Zero platform fees · Money settles directly into your linked bank account.
          </p>
        </div>
      )}
    </div>
  );
};
