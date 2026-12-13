import React, { useEffect, useState } from 'react';
import { WifiOff, RefreshCw, AlertTriangle, CheckCircle2 } from 'lucide-react';
import { listQueuedMutations, flushDiarySyncQueue } from '../../lib/offlineSyncDb.ts';
import { getAuthHeaders } from '../../services/api.ts';
import { useAuth } from '../../context/AuthContext.tsx';

export const OfflineIndicator: React.FC = () => {
  const { user } = useAuth();
  const [isOnline, setIsOnline] = useState(() => (typeof navigator !== 'undefined' ? navigator.onLine : true));
  const [pendingCount, setPendingCount] = useState(0);
  const [conflictCount, setConflictCount] = useState(0);
  const [isSyncing, setIsSyncing] = useState(false);
  const [lastSyncedBanner, setLastSyncedBanner] = useState<string | null>(null);

  const refreshQueueCount = async () => {
    try {
      const items = await listQueuedMutations(user?.id);
      setPendingCount(items.filter((i) => i.status === 'pending' || i.status === 'syncing' || i.status === 'failed').length);
      setConflictCount(items.filter((i) => i.status === 'conflict').length);
    } catch {
      // Ignore IndexedDB unavailability
    }
  };

  const triggerManualSync = async () => {
    if (!navigator.onLine || isSyncing) return;
    setIsSyncing(true);
    try {
      const headers = await getAuthHeaders();
      const res = await flushDiarySyncQueue(user?.id, headers.Authorization);
      if (res.syncedCount > 0) {
        setLastSyncedBanner(`Synced ${res.syncedCount} offline record${res.syncedCount > 1 ? 's' : ''}`);
        window.dispatchEvent(new CustomEvent('ks-diary-synced'));
        setTimeout(() => setLastSyncedBanner(null), 4000);
      }
      await refreshQueueCount();
    } finally {
      setIsSyncing(false);
    }
  };

  useEffect(() => {
    void refreshQueueCount();
    const onOnline = () => {
      setIsOnline(true);
      void triggerManualSync();
    };
    const onOffline = () => setIsOnline(false);
    const onQueueChanged = () => void refreshQueueCount();

    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    window.addEventListener('ks-offline-queue-changed', onQueueChanged);

    let swMessageHandler: ((ev: MessageEvent) => void) | null = null;
    if ('serviceWorker' in navigator) {
      swMessageHandler = (ev: MessageEvent) => {
        if (ev.data?.type === 'KS_BG_SYNC_RESULT') {
          void refreshQueueCount();
          if (ev.data.payload?.syncedCount > 0) {
            setLastSyncedBanner(`Background synced ${ev.data.payload.syncedCount} record(s)`);
            window.dispatchEvent(new CustomEvent('ks-diary-synced'));
            setTimeout(() => setLastSyncedBanner(null), 4000);
          }
        }
      };
      navigator.serviceWorker.addEventListener('message', swMessageHandler);
    }

    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('ks-offline-queue-changed', onQueueChanged);
      if ('serviceWorker' in navigator && swMessageHandler) {
        navigator.serviceWorker.removeEventListener('message', swMessageHandler);
      }
    };
  }, [user?.id]);

  if (isOnline && pendingCount === 0 && conflictCount === 0 && !lastSyncedBanner) {
    return null;
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className={`border-b px-4 py-2 text-xs font-medium transition-colors ${
        !isOnline
          ? 'bg-[#202B28] text-[#F8F8F2] border-[#124C3B]'
          : conflictCount > 0
          ? 'bg-red-50 text-red-900 border-red-200'
          : lastSyncedBanner
          ? 'bg-emerald-50 text-emerald-900 border-emerald-200'
          : 'bg-[#FFF8E7] text-[#202B28] border-[#F2B544]/50'
      }`}
    >
      <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          {!isOnline ? (
            <>
              <WifiOff className="w-3.5 h-3.5 text-[#F2B544] shrink-0" />
              <span>
                Offline mode active — attendance logs &amp; cached UPI QR remain saved locally and will auto-sync on reconnect.
              </span>
            </>
          ) : lastSyncedBanner ? (
            <>
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
              <span>{lastSyncedBanner}</span>
            </>
          ) : conflictCount > 0 ? (
            <>
              <AlertTriangle className="w-3.5 h-3.5 text-red-700 shrink-0" />
              <span>
                {conflictCount} offline diary update{conflictCount > 1 ? 's have' : ' has'} a timestamp conflict. Open Work Diary to review.
              </span>
            </>
          ) : (
            <>
              <RefreshCw className={`w-3.5 h-3.5 text-[#124C3B] shrink-0 ${isSyncing ? 'animate-spin' : ''}`} />
              <span>
                {pendingCount} offline work-diary record{pendingCount > 1 ? 's' : ''} queued for background sync.
              </span>
            </>
          )}
        </div>

        {isOnline && pendingCount > 0 && (
          <button
            type="button"
            onClick={() => void triggerManualSync()}
            disabled={isSyncing}
            className="px-2.5 py-1 rounded-md bg-[#124C3B] text-white font-semibold hover:bg-[#0C362A] disabled:opacity-60 cursor-pointer shrink-0"
          >
            {isSyncing ? 'Syncing...' : 'Sync Now'}
          </button>
        )}
      </div>
    </div>
  );
};
