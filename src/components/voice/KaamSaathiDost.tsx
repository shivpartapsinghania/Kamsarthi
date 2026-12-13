import React, { useState, useEffect, useRef } from 'react';
import { useLanguage } from '../../context/LanguageContext.tsx';
import { useAuth } from '../../context/AuthContext.tsx';
import {
  talkToKaamSaathiDost,
  logWorkDiary,
  updateWorkDiary,
  applyForJob,
  generateTtsAudio,
  getAuthHeaders,
} from '../../services/api.ts';
import { enqueueDiaryMutation, registerBackgroundDiarySync } from '../../lib/offlineSyncDb.ts';
import { VoiceOrbIllustration, VoiceOrbState } from '../ui/MotionPrimitives.tsx';
import {
  Mic,
  MicOff,
  Send,
  Volume2,
  VolumeX,
  X,
  CheckCircle2,
  ArrowRight,
  AlertCircle,
  ShieldAlert,
  Pencil,
  Briefcase,
  IndianRupee,
} from 'lucide-react';
import { LanguageCode } from '../../types/index.ts';

interface KaamSaathiDostProps {
  isOpen: boolean;
  onClose: () => void;
  onNavigateToTab?: (tab: string) => void;
  onDiaryUpdated?: () => void;
}

interface PendingActionState {
  type: 'log_diary' | 'edit_diary' | 'navigate_tab' | 'apply_job' | 'wage_inquiry';
  title: string;
  summary: string;
  payload: any;
  status: 'pending' | 'confirmed' | 'cancelled';
}

interface ChatMessage {
  id: string;
  sender: 'user' | 'dost';
  text: string;
  timestamp: string;
  isVoice?: boolean;
  pendingConfirmation?: PendingActionState;
}

export const KaamSaathiDost: React.FC<KaamSaathiDostProps> = ({
  isOpen,
  onClose,
  onNavigateToTab,
  onDiaryUpdated,
}) => {
  const { language, setLanguage, t } = useLanguage();
  const { user } = useAuth();

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [inputText, setInputText] = useState('');
  const [isListening, setIsListening] = useState(false);
  const [isSpeakingAudio, setIsSpeakingAudio] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [audioMuted, setAudioMuted] = useState(false);
  const [speechError, setSpeechError] = useState<string | null>(null);
  const [hasServerError, setHasServerError] = useState(false);
  const [isOffline, setIsOffline] = useState<boolean>(
    typeof navigator !== 'undefined' ? !navigator.onLine : false
  );
  const [confirmBusyId, setConfirmBusyId] = useState<string | null>(null);
  const [activeConfirmModal, setActiveConfirmModal] = useState<{
    msgId: string;
    action: PendingActionState;
  } | null>(null);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const recognitionRef = useRef<any>(null);
  const ttsAudioRef = useRef<HTMLAudioElement | null>(null);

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

  useEffect(() => {
    if (messages.length === 0) {
      const greetingText =
        language === 'hi'
          ? `नमस्ते ${user?.name || 'साथी'}! मैं कामसाथी दोस्त हूँ। बोलकर या लिखकर कमाई का हिसाब, नजदीकी काम, हाजिरी या सरकारी योजनाओं के बारे में पूछें।`
          : language === 'kn'
          ? `ನಮಸ್ಕಾರ ${user?.name || 'ಗೆಳೆಯ'}! ನಾನು ಕಾಮ್‌ಸಾಥಿ ದೋಸ್ತ್. ದಿನಗೂಲಿ ಲೆಕ್ಕ, ಹತ್ತಿರದ ಕೆಲಸ, ಹಾಜರಾತಿ ಅಥವಾ ಸರ್ಕಾರಿ ಯೋಜನೆಗಳ ಬಗ್ಗೆ ಕೇಳಿ.`
          : `Hello ${user?.name || 'Friend'}! I am KaamSaathi Dost. Ask by voice or text (Hindi, Kannada, English, Hinglish, or Kanglish) to check wages, find/apply for jobs, or log/edit today's attendance.`;

      setMessages([
        {
          id: 'msg_welcome',
          sender: 'dost',
          text: greetingText,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        },
      ]);
    }
  }, [language, user?.name]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isLoading]);

  useEffect(() => {
    const SpeechRecognition =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;

    if (SpeechRecognition) {
      const recognition = new SpeechRecognition();
      recognition.continuous = false;
      recognition.interimResults = false;
      recognition.lang = language === 'hi' ? 'hi-IN' : language === 'kn' ? 'kn-IN' : 'en-IN';

      recognition.onstart = () => {
        setIsListening(true);
        setSpeechError(null);
      };

      recognition.onresult = (event: any) => {
        const transcript = event.results[0][0].transcript;
        if (transcript) {
          void handleSendMessage(transcript, true);
        }
      };

      recognition.onerror = (event: any) => {
        setIsListening(false);
        if (event.error === 'not-allowed') {
          setSpeechError('Microphone permission denied. You can type your message below.');
        } else if (event.error !== 'no-speech') {
          setSpeechError('Voice recognition paused. Feel free to type below.');
        }
      };

      recognition.onend = () => {
        setIsListening(false);
      };

      recognitionRef.current = recognition;
    }
  }, [language]);

  const toggleListening = () => {
    if (!recognitionRef.current) {
      setSpeechError('Voice microphone input is unavailable in this browser. Type your message below instead.');
      return;
    }

    if (isListening) {
      recognitionRef.current.stop();
    } else {
      recognitionRef.current.lang =
        language === 'hi' ? 'hi-IN' : language === 'kn' ? 'kn-IN' : 'en-IN';
      try {
        setSpeechError(null);
        recognitionRef.current.start();
      } catch {
        recognitionRef.current.stop();
      }
    }
  };

  const stopAudio = () => {
    if (ttsAudioRef.current) {
      ttsAudioRef.current.pause();
      ttsAudioRef.current = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setIsSpeakingAudio(false);
  };

  const speakText = async (text: string, force = false) => {
    if (audioMuted && !force) return;
    stopAudio();
    const cleanText = text.replace(/[*#_`]/g, '').trim();
    if (!cleanText) return;

    if (!isOffline) {
      try {
        const tts = await generateTtsAudio({ text: cleanText, language });
        if (tts.available && tts.audioGenerated && tts.audioBase64) {
          const audio = new Audio(`data:${tts.mimeType || 'audio/wav'};base64,${tts.audioBase64}`);
          ttsAudioRef.current = audio;
          audio.onplay = () => setIsSpeakingAudio(true);
          audio.onended = () => setIsSpeakingAudio(false);
          audio.onerror = () => setIsSpeakingAudio(false);
          await audio.play();
          return;
        }
      } catch {
        // Fall back to browser speech synthesis if available
      }
    }

    if (!('speechSynthesis' in window)) return;
    const utterance = new SpeechSynthesisUtterance(cleanText);
    utterance.lang = language === 'hi' ? 'hi-IN' : language === 'kn' ? 'kn-IN' : 'en-IN';
    utterance.rate = 0.95;

    utterance.onstart = () => setIsSpeakingAudio(true);
    utterance.onend = () => setIsSpeakingAudio(false);
    utterance.onerror = () => setIsSpeakingAudio(false);

    window.speechSynthesis.speak(utterance);
  };

  const handleSendMessage = async (userText: string, fromVoice = false) => {
    if (!userText.trim()) return;

    setHasServerError(false);
    const userMsg: ChatMessage = {
      id: `usr_${Date.now()}`,
      sender: 'user',
      text: userText,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      isVoice: fromVoice,
    };

    setMessages((prev) => [...prev, userMsg]);
    setInputText('');
    setIsLoading(true);

    if (isOffline) {
      setIsLoading(false);
      setHasServerError(true);
      const offlineActionId = `dst_offline_${Date.now()}`;
      const lower = userText.toLowerCase();
      const offlineAttendanceMatch =
        user?.role === 'worker' &&
        /(attendance|haziri|kaam|record|हाजिरी|ಹಾಜರಾತಿ)/i.test(lower);

      const offlineConfirm: PendingActionState | undefined = offlineAttendanceMatch
        ? {
            type: 'log_diary',
            title:
              language === 'hi'
                ? 'ऑफलाइन हाजिरी सुरक्षित करें?'
                : language === 'kn'
                ? 'ಆಫ್‌ಲೈನ್ ಹಾಜರಾತಿ ಉಳಿಸಿ?'
                : 'Queue Offline Attendance Log?',
            summary: `Date ${new Date().toISOString().split('T')[0]} · Saved to IndexedDB & BackgroundSynced upon reconnect.`,
            payload: {
              workDate: new Date().toISOString().split('T')[0],
              employerName: 'Direct Site Contractor',
              agreedDailyWage: 750,
              hoursWorked: 8,
              overtimeHours: 0,
              paymentReceived: 0,
              notes: 'Queued offline via KaamSaathi Dost voice assistant',
            },
            status: 'pending',
          }
        : undefined;

      setMessages((prev) => [
        ...prev,
        {
          id: offlineActionId,
          sender: 'dost',
          text: offlineConfirm
            ? 'आप अभी ऑफलाइन हैं। आप नीचे पुष्टि करके आज की हाजिरी लोकल IndexedDB में सेव कर सकते हैं; इंटरनेट आते ही यह स्वतः सिंक हो जाएगी।'
            : language === 'hi'
            ? 'आप अभी ऑफलाइन हैं। इंटरनेट कनेक्शन वापस आने पर कामसाथी दोस्त फिर से जुड़ जाएगा।'
            : language === 'kn'
            ? 'ನೀವು ಪ್ರಸ್ತುತ ಆಫ್‌ಲೈನ್‌ನಲ್ಲಿದ್ದೀರಿ. ಇಂಟರ್ನೆಟ್ ಸಂಪರ್ಕ ಬಂದ ನಂತರ ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.'
            : 'You appear to be offline. Reconnect for AI responses, or ask to queue today’s attendance offline.',
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          pendingConfirmation: offlineConfirm,
        },
      ]);
      if (offlineConfirm) {
        setActiveConfirmModal({ msgId: offlineActionId, action: offlineConfirm });
      }
      return;
    }

    try {
      const response = await talkToKaamSaathiDost(userText, language);

      const actionState: PendingActionState | undefined = response.pendingConfirmation
        ? {
            ...response.pendingConfirmation,
            status: 'pending',
          }
        : undefined;

      const msgId = `dst_${Date.now()}`;
      const dostMsg: ChatMessage = {
        id: msgId,
        sender: 'dost',
        text: response.message,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        pendingConfirmation: actionState,
      };

      setMessages((prev) => [...prev, dostMsg]);

      if (actionState) {
        setActiveConfirmModal({ msgId, action: actionState });
      }

      if (!audioMuted) {
        void speakText(response.audioText || response.message);
      }
    } catch {
      setHasServerError(true);
      const errorMsg: ChatMessage = {
        id: `dst_err_${Date.now()}`,
        sender: 'dost',
        text:
          language === 'hi'
            ? 'क्षमा करें, अभी सर्वर से जुड़ने में समस्या आ रही है। कृपया साइन इन जांचें या पुनः प्रयास करें।'
            : language === 'kn'
            ? 'ಕ್ಷಮಿಸಿ, ಸಂಪರ್ಕದಲ್ಲಿ ವಿಳಂಬವಾಗಿದೆ. ದಯವಿಟ್ಟು ಸೈನ್ ಇನ್ ಪರಿಶೀಲಿಸಿ ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.'
            : 'Sorry, please sign in or try again in a moment.',
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      };
      setMessages((prev) => [...prev, errorMsg]);
    } finally {
      setIsLoading(false);
    }
  };

  const markMessageActionStatus = (msgId: string, status: 'confirmed' | 'cancelled') => {
    setMessages((prev) =>
      prev.map((m) =>
        m.id === msgId && m.pendingConfirmation
          ? { ...m, pendingConfirmation: { ...m.pendingConfirmation, status } }
          : m
      )
    );
  };

  const handleConfirmPendingAction = async (msgId: string, action: PendingActionState) => {
    if (action.type === 'navigate_tab' || action.type === 'wage_inquiry') {
      markMessageActionStatus(msgId, 'confirmed');
      setActiveConfirmModal(null);
      if (onNavigateToTab && action.payload?.tab) {
        onNavigateToTab(action.payload.tab);
        onClose();
      }
      return;
    }

    setConfirmBusyId(msgId);
    try {
      if (action.type === 'log_diary') {
        const clientSyncId = `voice_sync_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
        if (!navigator.onLine && user?.id) {
          const headers = await getAuthHeaders();
          await enqueueDiaryMutation({
            clientSyncId,
            userId: user.id,
            operation: 'log_diary',
            endpoint: '/api/diary/log',
            method: 'POST',
            payload: action.payload,
            authHeader: headers.Authorization,
            clientTimestamp: new Date().toISOString(),
            status: 'pending',
            retryCount: 0,
          });
          await registerBackgroundDiarySync();
        } else {
          await logWorkDiary({ ...action.payload, clientSyncId, clientTimestamp: new Date().toISOString() });
        }
        markMessageActionStatus(msgId, 'confirmed');
        setActiveConfirmModal(null);
        if (onDiaryUpdated) onDiaryUpdated();
        window.dispatchEvent(new CustomEvent('ks-diary-synced'));
        setMessages((prev) => [
          ...prev,
          {
            id: `dst_saved_${Date.now()}`,
            sender: 'dost',
            text:
              language === 'hi'
                ? 'आपकी पुष्टि के बाद आज की हाजिरी कार्य डायरी में सुरक्षित दर्ज हो गई है।'
                : language === 'kn'
                ? 'ನಿಮ್ಮ ದೃಢೀಕರಣದ ನಂತರ ಇಂದಿನ ಹಾಜರಾತಿ ವರ್ಕ್ ಡೈರಿಯಲ್ಲಿ ಉಳಿಸಲಾಗಿದೆ.'
                : 'Confirmed and saved safely to your Work Diary.',
            timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          },
        ]);
      } else if (action.type === 'edit_diary') {
        await updateWorkDiary(action.payload.entryId, {
          hoursWorked: action.payload.hoursWorked,
          agreedDailyWage: action.payload.agreedDailyWage,
          notes: action.payload.notes,
          expectedUpdatedAt: action.payload.expectedUpdatedAt,
        });
        markMessageActionStatus(msgId, 'confirmed');
        setActiveConfirmModal(null);
        if (onDiaryUpdated) onDiaryUpdated();
        window.dispatchEvent(new CustomEvent('ks-diary-synced'));
        setMessages((prev) => [
          ...prev,
          {
            id: `dst_edited_${Date.now()}`,
            sender: 'dost',
            text:
              language === 'hi'
                ? 'आपकी पुष्टि के बाद कार्य डायरी की प्रविष्टि अपडेट कर दी गई है।'
                : language === 'kn'
                ? 'ನಿಮ್ಮ ದೃಢೀಕರಣದ ನಂತರ ಡೈರಿ ನಮೂದು ನವೀಕರಿಸಲಾಗಿದೆ.'
                : 'Work diary entry updated safely after your confirmation.',
            timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          },
        ]);
      } else if (action.type === 'apply_job') {
        await applyForJob(action.payload.jobId, {
          dailyWageBid: action.payload.dailyWageBid,
          note: action.payload.note,
        });
        markMessageActionStatus(msgId, 'confirmed');
        setActiveConfirmModal(null);
        setMessages((prev) => [
          ...prev,
          {
            id: `dst_applied_${Date.now()}`,
            sender: 'dost',
            text:
              language === 'hi'
                ? `आपका आवेदन "${action.payload.jobTitle}" के लिए सफलतापूर्वक भेज दिया गया है।`
                : language === 'kn'
                ? `"${action.payload.jobTitle}" ಉದ್ಯೋಗಕ್ಕೆ ನಿಮ್ಮ ಅರ್ಜಿ ಯಶಸ್ವಿಯಾಗಿ ಸಲ್ಲಿಕೆಯಾಗಿದೆ.`
                : `Confirmed! Your application for "${action.payload.jobTitle}" has been submitted.`,
            timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          },
        ]);
      }
    } catch (err: any) {
      setSpeechError(err?.message || 'Unable to complete requested action.');
    } finally {
      setConfirmBusyId(null);
    }
  };

  const handleCancelPendingAction = (msgId: string) => {
    markMessageActionStatus(msgId, 'cancelled');
    setActiveConfirmModal(null);
  };

  if (!isOpen) return null;

  const orbState: VoiceOrbState = isOffline
    ? 'offline'
    : isListening
    ? 'listening'
    : isLoading
    ? 'thinking'
    : isSpeakingAudio
    ? 'speaking'
    : hasServerError || Boolean(speechError)
    ? 'error'
    : 'idle';

  const quickChips =
    language === 'hi'
      ? [
          { label: 'मेरा बकाया कितना है?', query: 'मेरा कितना पैसा बकाया है?' },
          { label: 'हाजिरी ₹800 दर्ज करें', query: 'आज की हाजिरी ₹800 डायरी में दर्ज करो' },
          { label: 'आज के घंटे बदलें', query: 'edit attendance 9 hours 850' },
          { label: 'नजदीकी काम दिखाओ', query: 'मेरे नजदीकी काम दिखाओ' },
          { label: 'टॉप काम पर अप्लाई', query: 'apply to top job' },
        ]
      : language === 'kn'
      ? [
          { label: 'ಬಾಕಿ ವೇತನ ಎಷ್ಟು?', query: 'ನನ್ನ ಬಾಕಿ ಹಣ ಎಷ್ಟು?' },
          { label: 'ಇಂದಿನ ಹಾಜರಾತಿ ₹800', query: 'ಇಂದಿನ ಹಾಜರಾತಿ ₹800 ನಮೂದಿಸಿ' },
          { label: 'ಹಾಜರಾತಿ ತಿದ್ದುಪಡಿ', query: 'ಹಾಜರಾತಿ ತಿದ್ದುಪಡಿ 9 ಗಂಟೆ 850' },
          { label: 'ಹತ್ತಿರದ ಕೆಲಸ', query: 'ನನ್ನ ಹತ್ತಿರದ ಉದ್ಯೋಗಗಳನ್ನು ತೋರಿಸಿ' },
          { label: 'ಕೆಲಸಕ್ಕೆ ಅರ್ಜಿ', query: 'ಕೆಲಸಕ್ಕೆ ಅರ್ಜಿ ಹಾಕು' },
        ]
      : [
          { label: 'Pending Wages', query: 'How much payment is pending in my diary?' },
          { label: 'Log Today Attendance', query: 'Record today attendance ₹800' },
          { label: 'Edit Last Entry', query: 'Edit attendance 9 hours ₹850' },
          { label: 'Find Nearby Jobs', query: 'Find nearby jobs near me' },
          { label: 'Apply Top Job', query: 'Apply to matching job' },
        ];

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-[#124C3B]/45 backdrop-blur-xs">
      <div className="bg-white w-full sm:max-w-xl sm:rounded-2xl rounded-t-2xl shadow-2xl flex flex-col h-[88vh] sm:h-[660px] border border-[#E7EBE5] overflow-hidden relative">
        {/* Fixed-height Header with Zero-CLS Animated Voice Orb & Low-Spec Waveform */}
        <div className="bg-[#124C3B] text-[#F8F8F2] px-5 py-3.5 min-h-[72px] flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <VoiceOrbIllustration state={orbState} size="sm" />
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h3 className="font-bold text-base font-display tracking-tight text-white truncate">
                  KaamSaathi Dost
                </h3>
                <span className="text-[10px] font-mono text-[#F2B544] uppercase font-semibold shrink-0">
                  {orbState === 'offline'
                    ? 'Offline'
                    : orbState === 'error'
                    ? 'Attention'
                    : orbState === 'listening'
                    ? 'Listening'
                    : orbState === 'thinking'
                    ? 'Processing'
                    : orbState === 'speaking'
                    ? 'Speaking'
                    : 'Voice Ready'}
                </span>
              </div>
              <p className="text-[11px] text-[#F8F8F2]/80 font-sans truncate">
                {language === 'hi'
                  ? 'हिंदी · Hinglish · आपकी पुष्टि के बाद ही डेटा सेव होगा'
                  : language === 'kn'
                  ? 'ಕನ್ನಡ · Kanglish · ನಿಮ್ಮ ಒಪ್ಪಿಗೆಯ ನಂತರವೇ ಉಳಿಸಲಾಗುತ್ತದೆ'
                  : 'EN · HI · KN + Hinglish/Kanglish · Safe Confirm-Before-Action'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <div className="hidden sm:flex items-center bg-white/10 rounded-lg p-0.5 text-[11px] font-semibold mr-1">
              {(['en', 'hi', 'kn'] as LanguageCode[]).map((lang) => (
                <button
                  key={lang}
                  type="button"
                  onClick={() => setLanguage(lang)}
                  className={`px-2 py-1 rounded-md cursor-pointer transition-colors ${
                    language === lang ? 'bg-[#F2B544] text-[#124C3B]' : 'text-white/80 hover:text-white'
                  }`}
                >
                  {lang.toUpperCase()}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => {
                if (isSpeakingAudio) stopAudio();
                setAudioMuted(!audioMuted);
              }}
              className="p-2 text-white/80 hover:text-white rounded-lg hover:bg-white/10 transition-colors cursor-pointer"
              title={audioMuted ? 'Unmute Audio' : 'Mute Audio'}
            >
              {audioMuted ? <VolumeX className="w-4 h-4 text-rose-300" /> : <Volume2 className="w-4 h-4 text-[#F2B544]" />}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-2 text-white/80 hover:text-white rounded-lg hover:bg-white/10 transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Chat Messages scroll area */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3.5 bg-[#F8F8F2]">
          {messages.map((msg) => (
            <div
              key={msg.id}
              className={`flex flex-col ${msg.sender === 'user' ? 'items-end' : 'items-start'}`}
            >
              <div
                className={`max-w-[86%] rounded-2xl px-4 py-3 text-sm leading-relaxed shadow-xs ${
                  msg.sender === 'user'
                    ? 'bg-[#124C3B] text-[#F8F8F2] rounded-br-xs'
                    : 'bg-white text-[#202B28] border border-[#E7EBE5] rounded-bl-xs'
                }`}
              >
                {msg.isVoice && (
                  <div className="flex items-center gap-1 text-[11px] text-[#F2B544] mb-1 font-medium">
                    <Mic className="w-3 h-3" />
                    <span>Voice Input</span>
                  </div>
                )}
                <div className="whitespace-pre-wrap">{msg.text}</div>

                {/* Inline Action Confirmation Card */}
                {msg.pendingConfirmation && (
                  <div className="mt-3 p-3.5 rounded-xl bg-[#FEF6E6] border border-[#F2B544]/50 space-y-2 text-xs text-[#202B28]">
                    <div className="font-bold text-[#124C3B]">{msg.pendingConfirmation.title}</div>
                    <p className="text-[#52605B] leading-relaxed">{msg.pendingConfirmation.summary}</p>

                    {msg.pendingConfirmation.status === 'pending' && (
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => setActiveConfirmModal({ msgId: msg.id, action: msg.pendingConfirmation! })}
                          className="px-3.5 py-1.5 rounded-lg bg-[#124C3B] hover:bg-[#0e3c2f] text-white font-semibold flex items-center gap-1.5 cursor-pointer"
                        >
                          <ShieldAlert className="w-3.5 h-3.5 text-[#F2B544]" />
                          <span>Review &amp; Confirm Action</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleCancelPendingAction(msg.id)}
                          className="px-3 py-1.5 rounded-lg border border-[#E7EBE5] bg-white text-[#52605B] hover:text-[#202B28] font-medium cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    )}

                    {msg.pendingConfirmation.status === 'confirmed' && (
                      <div className="text-[#0D9488] font-semibold flex items-center gap-1">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Confirmed by you</span>
                      </div>
                    )}

                    {msg.pendingConfirmation.status === 'cancelled' && (
                      <div className="text-[#52605B] italic">Cancelled — nothing was saved.</div>
                    )}
                  </div>
                )}

                <div
                  className={`text-[10px] mt-1.5 flex items-center justify-between gap-3 ${
                    msg.sender === 'user' ? 'text-[#F8F8F2]/70' : 'text-[#52605B]'
                  }`}
                >
                  {msg.sender === 'dost' ? (
                    <button
                      type="button"
                      onClick={() => void speakText(msg.text, true)}
                      className="flex items-center gap-1 text-[#0D9488] hover:text-[#124C3B] font-semibold cursor-pointer"
                    >
                      <Volume2 className="w-3 h-3" />
                      <span>Replay</span>
                    </button>
                  ) : (
                    <span />
                  )}
                  <span>{msg.timestamp}</span>
                </div>
              </div>
            </div>
          ))}

          {isLoading && (
            <div className="flex items-center gap-2.5 text-[#52605B] text-xs py-2.5 px-3.5 bg-white rounded-xl w-fit border border-[#E7EBE5] shadow-xs">
              <VoiceOrbIllustration state="thinking" size="sm" />
              <span>
                {language === 'hi'
                  ? 'दोस्त आपकी जानकारी जांच रहा है...'
                  : language === 'kn'
                  ? 'ದೋಸ್ತ್ ವಿವರಗಳನ್ನು ಪರಿಶೀಲಿಸುತ್ತಿದೆ...'
                  : 'Dost is parsing your request...'}
              </span>
            </div>
          )}

          <div ref={messagesEndRef} />
        </div>

        {/* Dedicated Confirm-Before-Action Modal Overlay */}
        {activeConfirmModal && (
          <div className="absolute inset-0 z-20 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl w-full max-w-md border border-[#F2B544] shadow-2xl p-5 space-y-4">
              <div className="flex items-start justify-between gap-2 pb-2 border-b border-[#E7EBE5]">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-[#FEF6E6] border border-[#F2B544]/60 flex items-center justify-center text-[#124C3B] shrink-0">
                    {activeConfirmModal.action.type === 'edit_diary' ? (
                      <Pencil className="w-4 h-4 text-[#B57A12]" />
                    ) : activeConfirmModal.action.type === 'apply_job' ? (
                      <Briefcase className="w-4 h-4 text-[#0D9488]" />
                    ) : activeConfirmModal.action.type === 'wage_inquiry' ? (
                      <IndianRupee className="w-4 h-4 text-[#124C3B]" />
                    ) : (
                      <ShieldAlert className="w-4 h-4 text-[#B57A12]" />
                    )}
                  </div>
                  <div>
                    <div className="text-[10px] font-mono uppercase font-bold text-[#B57A12]">
                      Confirm Before Action
                    </div>
                    <h4 className="font-bold text-sm text-[#124C3B] font-display">
                      {activeConfirmModal.action.title}
                    </h4>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleCancelPendingAction(activeConfirmModal.msgId)}
                  className="text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="bg-[#F8F8F2] border border-[#E7EBE5] rounded-xl p-3.5 text-xs text-[#202B28] space-y-2">
                <p className="font-medium leading-relaxed">{activeConfirmModal.action.summary}</p>
                {activeConfirmModal.action.type === 'log_diary' && (
                  <div className="text-[11px] font-mono text-[#52605B] pt-1 border-t border-[#E7EBE5]">
                    Date: {activeConfirmModal.action.payload.workDate} · {activeConfirmModal.action.payload.hoursWorked}h · Wage ₹
                    {activeConfirmModal.action.payload.agreedDailyWage}
                  </div>
                )}
                {activeConfirmModal.action.type === 'edit_diary' && (
                  <div className="text-[11px] font-mono text-[#52605B] pt-1 border-t border-[#E7EBE5]">
                    New Hours: {activeConfirmModal.action.payload.hoursWorked}h · New Wage ₹
                    {activeConfirmModal.action.payload.agreedDailyWage}/day
                  </div>
                )}
              </div>

              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => handleCancelPendingAction(activeConfirmModal.msgId)}
                  className="px-4 py-2 rounded-xl border border-[#E7EBE5] text-xs font-semibold text-[#52605B] hover:text-[#202B28] cursor-pointer"
                >
                  Cancel · Do Not Save
                </button>
                <button
                  type="button"
                  disabled={confirmBusyId === activeConfirmModal.msgId}
                  onClick={() =>
                    void handleConfirmPendingAction(activeConfirmModal.msgId, activeConfirmModal.action)
                  }
                  className="px-4 py-2 rounded-xl bg-[#124C3B] hover:bg-[#0C362A] disabled:opacity-55 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer shadow-xs"
                >
                  {activeConfirmModal.action.type === 'navigate_tab' ||
                  activeConfirmModal.action.type === 'wage_inquiry' ? (
                    <>
                      <ArrowRight className="w-3.5 h-3.5 text-[#F2B544]" />
                      <span>Open Page Now</span>
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="w-3.5 h-3.5 text-[#F2B544]" />
                      <span>
                        {confirmBusyId === activeConfirmModal.msgId ? 'Executing...' : 'Yes, Confirm & Execute'}
                      </span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Quick Voice / Calculation Prompt Chips */}
        <div className="px-3 py-2 bg-white border-t border-[#E7EBE5] flex items-center gap-2 overflow-x-auto no-scrollbar shrink-0">
          <span className="text-[11px] font-semibold text-[#52605B] shrink-0">
            {language === 'hi' ? 'सुझाव:' : language === 'kn' ? 'ಸಲಹೆ:' : 'Try:'}
          </span>
          {quickChips.map((chip) => (
            <button
              key={chip.label}
              type="button"
              onClick={() => void handleSendMessage(chip.query, false)}
              className="text-xs bg-[#F8F8F2] hover:bg-[#E9F2EE] text-[#124C3B] border border-[#E7EBE5] rounded-lg px-2.5 py-1 whitespace-nowrap shrink-0 transition-colors cursor-pointer font-medium"
            >
              {chip.label}
            </button>
          ))}
        </div>

        {/* Fixed-Height Low-CLS Voice Active Dock */}
        <div className="min-h-[38px] bg-[#F8F8F2] border-t border-[#E7EBE5] px-4 flex items-center justify-between text-xs shrink-0">
          {isListening ? (
            <div className="flex items-center justify-between w-full text-[#124C3B] font-semibold">
              <div className="flex items-center gap-2">
                <Mic className="w-4 h-4 text-[#0D9488]" />
                <span>{t.listening}</span>
              </div>
              <span className="font-mono text-[11px] text-[#B57A12]">Speak clearly · Tap mic to stop</span>
            </div>
          ) : speechError ? (
            <div className="flex items-center justify-between w-full text-rose-800">
              <div className="flex items-center gap-1.5 truncate">
                <AlertCircle className="w-3.5 h-3.5 text-rose-600 shrink-0" />
                <span className="truncate">{speechError}</span>
              </div>
              <button
                type="button"
                onClick={() => setSpeechError(null)}
                className="text-[#124C3B] font-bold ml-2 cursor-pointer"
              >
                ×
              </button>
            </div>
          ) : (
            <div className="flex items-center justify-between w-full text-[11px] text-[#52605B]">
              <span>Supports Hinglish, Kanglish, Hindi, Kannada &amp; English</span>
              <span className="font-mono text-[#0D9488]">Zero auto-save guarantee</span>
            </div>
          )}
        </div>

        {/* Input Bar */}
        <div className="p-3 bg-white border-t border-[#E7EBE5] flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={toggleListening}
            className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 transition-all cursor-pointer shadow-xs ${
              isListening
                ? 'bg-rose-600 text-white ring-4 ring-rose-200'
                : 'bg-[#0D9488] hover:bg-[#0b7e74] text-white'
            }`}
            title={isListening ? 'Stop listening' : 'Start speaking in Hindi / English / Kannada'}
          >
            {isListening ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
          </button>

          <input
            type="text"
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && void handleSendMessage(inputText)}
            placeholder={isListening ? 'सुन रहे हैं / Listening...' : t.askDost}
            className="flex-1 bg-[#F8F8F2] hover:bg-white focus:bg-white text-[#202B28] text-sm px-3.5 py-2.5 rounded-xl border border-[#E7EBE5] focus:outline-none focus:ring-2 focus:ring-[#0D9488] transition-colors"
          />

          <button
            type="button"
            onClick={() => void handleSendMessage(inputText)}
            disabled={!inputText.trim() || isLoading}
            className="w-11 h-11 rounded-xl bg-[#124C3B] hover:bg-[#0e3c2f] disabled:opacity-40 text-white flex items-center justify-center shrink-0 transition-colors cursor-pointer"
            title="Send Message"
          >
            <Send className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
};
