import React, { useState } from 'react';
import { Download, Share, X } from 'lucide-react';
import { usePWAInstall } from '../../hooks/usePWAInstall.ts';

export const PWAInstallButton: React.FC = () => {
  const { canInstallNatively, isInstalled, isIosSafari, promptInstall } = usePWAInstall();
  const [showIosGuide, setShowIosGuide] = useState(false);

  if (isInstalled) return null;
  if (!canInstallNatively && !isIosSafari) return null;

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => {
          if (canInstallNatively) {
            void promptInstall();
          } else {
            setShowIosGuide((v) => !v);
          }
        }}
        className="flex items-center gap-1.5 px-2.5 py-2 text-xs font-semibold text-[#124C3B] bg-[#F2B544]/20 hover:bg-[#F2B544]/30 border border-[#F2B544]/60 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
        title="Install KaamSaathi Offline App"
      >
        <Download className="w-3.5 h-3.5 text-[#124C3B]" />
        <span className="hidden md:inline">Install App</span>
      </button>

      {showIosGuide && isIosSafari && (
        <div className="absolute right-0 mt-2 w-64 bg-white border border-[#E7EBE5] rounded-xl shadow-lg p-3.5 text-xs text-[#202B28] z-50">
          <div className="flex items-center justify-between mb-1.5">
            <span className="font-bold text-[#124C3B]">Install on iPhone / iPad</span>
            <button
              type="button"
              onClick={() => setShowIosGuide(false)}
              className="p-0.5 text-[#53615C] hover:text-[#202B28] cursor-pointer"
              aria-label="Close install instructions"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <p className="text-[#53615C] leading-relaxed">
            Tap <Share className="inline w-3.5 h-3.5 text-[#124C3B] mx-0.5" /> <strong>Share</strong> in Safari, then choose{' '}
            <strong>&ldquo;Add to Home Screen&rdquo;</strong> for offline diary &amp; UPI QR access.
          </p>
        </div>
      )}
    </div>
  );
};
