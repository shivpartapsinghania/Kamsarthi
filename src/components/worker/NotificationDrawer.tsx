import React, { useState } from 'react';
import { useNotifications } from '../../context/NotificationContext.tsx';
import { useAuth } from '../../context/AuthContext.tsx';
import {
  Bell,
  CheckCircle2,
  MapPin,
  IndianRupee,
  SlidersHorizontal,
  X,
  Volume2,
  VolumeX,
  Sparkles,
  ArrowRight,
  ExternalLink,
  Radio,
  Zap,
  Check
} from 'lucide-react';

interface NotificationDrawerProps {
  onNavigateToJob?: (jobId: string) => void;
}

export const NotificationDrawer: React.FC<NotificationDrawerProps> = ({ onNavigateToJob }) => {
  const { user } = useAuth();
  const {
    notifications,
    unreadCount,
    preferences,
    isDrawerOpen,
    setIsDrawerOpen,
    activeToast,
    dismissToast,
    markAsRead,
    markAllAsRead,
    updatePrefs,
    triggerSimulation,
    connected,
  } = useNotifications();

  const [showSettings, setShowSettings] = useState(false);
  const [selectedTrades, setSelectedTrades] = useState<string[]>(
    preferences?.preferredTrades || ['Plumber', 'Electrician']
  );
  const [radiusKm, setRadiusKm] = useState<number>(preferences?.maxRadiusKm || 25);
  const [minWage, setMinWage] = useState<number>(preferences?.minDailyWage || 700);
  const [alertSound, setAlertSound] = useState<boolean>(preferences?.alertSound ?? true);
  const [isSimulating, setIsSimulating] = useState(false);

  const availableTrades = ['Plumber', 'Electrician', 'Mason', 'Welder', 'Carpenter', 'Painter'];

  const handleSavePreferences = async (e: React.FormEvent) => {
    e.preventDefault();
    await updatePrefs({
      preferredTrades: selectedTrades,
      maxRadiusKm: radiusKm,
      minDailyWage: minWage,
      alertSound,
      enabled: true,
    });
    setShowSettings(false);
  };

  const toggleTrade = (trade: string) => {
    setSelectedTrades((prev) =>
      prev.includes(trade) ? prev.filter((t) => t !== trade) : [...prev, trade]
    );
  };

  const handleTriggerSimulatedPost = async () => {
    setIsSimulating(true);
    const primaryTrade = selectedTrades[0] || 'Plumber';
    await triggerSimulation(primaryTrade, minWage + 100, 'Whitefield');
    setTimeout(() => {
      setIsSimulating(false);
    }, 1000);
  };

  const handleJobClick = (jobId: string, notifId: string) => {
    markAsRead(notifId);
    setIsDrawerOpen(false);
    if (onNavigateToJob) {
      onNavigateToJob(jobId);
    }
  };

  return (
    <>
      {/* Real-time Floating Toast Alert */}
      {activeToast && (
        <div className="fixed top-20 right-4 z-50 max-w-sm w-full bg-slate-900 text-white rounded-2xl p-4 shadow-2xl border border-teal-500/40 animate-in fade-in slide-in-from-top-4 duration-300">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-teal-500/20 border border-teal-500/40 flex items-center justify-center text-teal-400 shrink-0">
                <Zap className="w-5 h-5 animate-bounce" />
              </div>
              <div>
                <div className="flex items-center gap-1.5">
                  <span className="text-[10px] font-mono uppercase bg-teal-950 text-teal-300 border border-teal-700/60 px-1.5 py-0.2 rounded font-bold">
                    Real-Time Match
                  </span>
                  <span className="text-xs text-slate-400">Just now</span>
                </div>
                <h4 className="font-bold text-sm text-white line-clamp-1 mt-0.5">
                  {activeToast.jobTitle}
                </h4>
              </div>
            </div>

            <button
              onClick={dismissToast}
              className="text-slate-400 hover:text-white p-1 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="mt-2.5 text-xs text-slate-300 space-y-1 bg-slate-950/60 p-2.5 rounded-xl border border-slate-800">
            <div className="flex items-center justify-between">
              <span>{activeToast.locationArea}</span>
              <span className="font-mono text-teal-400 font-bold">{activeToast.distanceKm} km away</span>
            </div>
            <div className="flex items-center justify-between font-mono">
              <span className="text-slate-400">Offered Daily Wage:</span>
              <strong className="text-amber-400 font-bold text-sm">₹{activeToast.wageAmount}/day</strong>
            </div>
          </div>

          <div className="mt-3 flex items-center justify-end gap-2">
            <button
              onClick={dismissToast}
              className="text-xs text-slate-400 hover:text-white px-2 py-1 cursor-pointer"
            >
              Dismiss
            </button>
            <button
              onClick={() => {
                dismissToast();
                handleJobClick(activeToast.jobId, activeToast.id);
              }}
              className="px-3.5 py-1.5 bg-teal-600 hover:bg-teal-500 text-slate-950 font-bold text-xs rounded-lg transition-colors cursor-pointer flex items-center gap-1"
            >
              <span>View & Apply</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Slide-out Drawer */}
      {isDrawerOpen && (
        <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white w-full sm:max-w-md h-full shadow-2xl flex flex-col border-l border-slate-200 animate-in slide-in-from-right duration-200">
            {/* Header */}
            <div className="p-4 sm:p-5 border-b border-slate-100 flex items-center justify-between shrink-0 bg-slate-50/50">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-teal-100 text-teal-800 flex items-center justify-center font-bold">
                  <Bell className="w-5 h-5" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="font-bold text-base text-slate-900 font-display">
                      Job Match Alerts
                    </h3>
                    {unreadCount > 0 && (
                      <span className="bg-rose-600 text-white font-mono text-[11px] font-bold px-2 py-0.2 rounded-full">
                        {unreadCount} new
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-1 text-[11px] text-slate-500">
                    <span className={`w-2 h-2 rounded-full ${connected ? 'bg-emerald-500' : 'bg-amber-500'}`} />
                    <span>{connected ? 'Live WebSocket Connected' : 'Reconnecting...'}</span>
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-1">
                <button
                  onClick={() => setShowSettings(!showSettings)}
                  className={`p-2 rounded-lg border transition-colors cursor-pointer ${
                    showSettings
                      ? 'bg-teal-50 text-teal-800 border-teal-300'
                      : 'bg-white hover:bg-slate-100 text-slate-600 border-slate-200'
                  }`}
                  title="Alert Preferences"
                >
                  <SlidersHorizontal className="w-4 h-4" />
                </button>
                <button
                  onClick={() => setIsDrawerOpen(false)}
                  className="p-2 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Simulated Contractor Job Trigger Button for testing live notifications */}
            <div className="px-4 py-2.5 bg-teal-50/80 border-b border-teal-100 flex items-center justify-between text-xs">
              <div className="flex items-center gap-1.5 text-teal-900 font-medium">
                <Sparkles className="w-4 h-4 text-teal-600" />
                <span>Test Live Employer Job Broadcast</span>
              </div>
              <button
                onClick={handleTriggerSimulatedPost}
                disabled={isSimulating}
                className="px-2.5 py-1 bg-teal-700 hover:bg-teal-800 text-white rounded-md text-[11px] font-semibold cursor-pointer shadow-xs disabled:opacity-50"
              >
                {isSimulating ? 'Broadcasting...' : 'Simulate Match'}
              </button>
            </div>

            {/* Alert Preferences Form (Collapsible) */}
            {showSettings && (
              <form onSubmit={handleSavePreferences} className="p-4 bg-slate-50 border-b border-slate-200 space-y-3.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-900 font-display">
                    Your Real-Time Alert Criteria
                  </span>
                  <span className="text-[11px] text-slate-500">Auto-matches new postings</span>
                </div>

                <div>
                  <label className="text-slate-700 font-medium block mb-1.5">
                    Subscribed Trades & Skills
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {availableTrades.map((trade) => {
                      const isSelected = selectedTrades.includes(trade);
                      return (
                        <button
                          key={trade}
                          type="button"
                          onClick={() => toggleTrade(trade)}
                          className={`px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer transition-colors ${
                            isSelected
                              ? 'bg-teal-700 text-white'
                              : 'bg-white text-slate-700 border border-slate-300'
                          }`}
                        >
                          {isSelected && <span className="mr-1">✓</span>}
                          {trade}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-slate-700 font-medium block mb-1">
                      Max Distance: <span className="font-mono font-bold text-slate-900">{radiusKm} km</span>
                    </label>
                    <input
                      type="range"
                      min={5}
                      max={50}
                      step={5}
                      value={radiusKm}
                      onChange={(e) => setRadiusKm(Number(e.target.value))}
                      className="w-full accent-teal-600 cursor-pointer"
                    />
                  </div>

                  <div>
                    <label className="text-slate-700 font-medium block mb-1">
                      Minimum Daily Wage
                    </label>
                    <div className="relative">
                      <span className="absolute left-2.5 top-1/2 -translate-y-1/2 font-bold text-slate-400">₹</span>
                      <input
                        type="number"
                        value={minWage}
                        onChange={(e) => setMinWage(Number(e.target.value))}
                        className="w-full pl-6 pr-2 py-1 bg-white border border-slate-300 rounded-lg text-xs font-mono font-bold"
                      />
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between pt-1">
                  <label className="flex items-center gap-2 cursor-pointer text-slate-700">
                    <input
                      type="checkbox"
                      checked={alertSound}
                      onChange={(e) => setAlertSound(e.target.checked)}
                      className="rounded text-teal-600"
                    />
                    <span>Play Audio Chime on Match</span>
                  </label>

                  <button
                    type="submit"
                    className="px-3.5 py-1.5 bg-slate-900 hover:bg-slate-800 text-white rounded-lg font-semibold cursor-pointer text-xs"
                  >
                    Save Preferences
                  </button>
                </div>
              </form>
            )}

            {/* Notifications List */}
            <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-slate-50/50">
              {notifications.length === 0 ? (
                <div className="text-center py-12 text-slate-500 space-y-2">
                  <Bell className="w-10 h-10 text-slate-300 mx-auto" />
                  <p className="font-semibold text-sm text-slate-700">No Job Alerts Yet</p>
                  <p className="text-xs text-slate-500 max-w-xs mx-auto">
                    When contractors post jobs matching your trade, radius, and wage preferences, alerts will appear here instantly.
                  </p>
                </div>
              ) : (
                <>
                  <div className="flex items-center justify-between pb-1">
                    <span className="text-xs text-slate-500 font-medium">
                      Recent Matches ({notifications.length})
                    </span>
                    {unreadCount > 0 && (
                      <button
                        onClick={markAllAsRead}
                        className="text-xs text-teal-700 hover:text-teal-900 font-semibold cursor-pointer"
                      >
                        Mark all as read
                      </button>
                    )}
                  </div>

                  {notifications.map((notif) => (
                    <div
                      key={notif.id}
                      className={`p-4 rounded-xl border transition-all ${
                        notif.read
                          ? 'bg-white border-slate-200'
                          : 'bg-teal-50/40 border-teal-300 ring-1 ring-teal-200'
                      }`}
                    >
                      <div className="flex items-center justify-between text-xs text-slate-500 mb-1">
                        <span className="font-semibold text-slate-800 truncate max-w-[200px]">
                          {notif.employerName}
                        </span>
                        <span className="font-mono text-[11px] text-teal-800 bg-teal-100/70 px-2 py-0.5 rounded font-bold">
                          {notif.matchScorePercent}% Match
                        </span>
                      </div>

                      <h4 className="font-bold text-sm text-slate-900 font-display leading-snug">
                        {notif.jobTitle}
                      </h4>

                      <div className="flex items-center gap-3 text-xs text-slate-600 mt-1.5 font-mono">
                        <div className="flex items-center gap-1">
                          <MapPin className="w-3.5 h-3.5 text-teal-600" />
                          <span>{notif.distanceKm} km · {notif.locationArea}</span>
                        </div>
                        <div className="flex items-center gap-0.5 text-slate-900 font-bold">
                          <IndianRupee className="w-3.5 h-3.5 text-amber-600" />
                          <span>{notif.wageAmount}/day</span>
                        </div>
                      </div>

                      {/* Match reasons breakdown */}
                      <div className="mt-2.5 pt-2 border-t border-slate-100 text-[11px] text-slate-600 space-y-0.5">
                        {notif.matchReasons.map((reason, i) => (
                          <div key={i} className="flex items-center gap-1.5 text-slate-700">
                            <Check className="w-3 h-3 text-teal-600 shrink-0" />
                            <span>{reason}</span>
                          </div>
                        ))}
                      </div>

                      <div className="mt-3 pt-2 border-t border-slate-100 flex items-center justify-between">
                        <span className="text-[10px] text-slate-400 font-mono">
                          {new Date(notif.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </span>

                        <button
                          onClick={() => handleJobClick(notif.jobId, notif.id)}
                          className="px-3 py-1.5 bg-slate-900 hover:bg-teal-700 text-white rounded-lg text-xs font-semibold transition-colors cursor-pointer flex items-center gap-1"
                        >
                          <span>View & Apply</span>
                          <ArrowRight className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  ))}
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
};
