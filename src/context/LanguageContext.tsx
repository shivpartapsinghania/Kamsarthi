import React, { createContext, useContext, useState, useEffect } from 'react';
import { LanguageCode } from '../types/index.ts';

interface Translations {
  tagline: string;
  hindiIdentity: string;
  findWork: string;
  trackEarnings: string;
  buildBetterFuture: string;
  workerDashboard: string;
  employerDashboard: string;
  forEmployers: string;
  adminPortal: string;
  voiceAssistant: string;
  nearbyJobs: string;
  workDiary: string;
  aiGuide: string;
  attendance: string;
  earnings: string;
  pendingPayment: string;
  receivedPayment: string;
  govSchemes: string;
  learning: string;
  safetyComplaints: string;
  emergencySos: string;
  switchRole: string;
  loginRegister: string;
  signIn: string;
  getStarted: string;
  applyNow: string;
  postJob: string;
  perDay: string;
  verifiedBadges: {
    mobile: string;
    identity: string;
    business: string;
    skills: string;
  };
  askDost: string;
  startSpeaking: string;
  listening: string;
}

const dictionaries: Record<LanguageCode, Translations> = {
  en: {
    tagline: 'Find Work. Track Earnings. Build a Better Future.',
    hindiIdentity: 'Kaam ka mauka, mehnat ka samman, aur behtar bhavishya.',
    findWork: 'Find Jobs',
    trackEarnings: 'Track Earnings',
    buildBetterFuture: 'Build a Better Future',
    workerDashboard: 'Worker Hub',
    employerDashboard: 'Employer Portal',
    forEmployers: 'For Employers',
    adminPortal: 'Admin Control',
    voiceAssistant: 'KaamSaathi Dost (Voice AI)',
    nearbyJobs: 'Find Jobs',
    workDiary: 'Work Diary & Earnings',
    aiGuide: 'AI Guidance',
    attendance: 'Attendance',
    earnings: 'My Earnings',
    pendingPayment: 'Pending Balance',
    receivedPayment: 'Received Payment',
    govSchemes: 'Government Schemes',
    learning: 'Learn & Grow',
    safetyComplaints: 'Safety & Support',
    emergencySos: 'Emergency SOS',
    switchRole: 'Demo Profiles',
    loginRegister: 'Sign In / Get Started',
    signIn: 'Sign In',
    getStarted: 'Get Started',
    applyNow: 'Apply Now',
    postJob: 'Post a Job',
    perDay: '/ day',
    verifiedBadges: {
      mobile: 'Mobile Verified',
      identity: 'Identity Verified (DigiLocker)',
      business: 'Business Verified (GSTIN)',
      skills: 'Skills Verified (Skill India)',
    },
    askDost: 'Speak or type your question...',
    startSpeaking: 'Press to Speak',
    listening: 'Listening to your voice...',
  },
  hi: {
    tagline: 'काम खोजें। कमाई का हिसाब रखें। बेहतर भविष्य बनाएं।',
    hindiIdentity: 'काम का मौका, मेहनत का सम्मान, और बेहतर भविष्य।',
    findWork: 'काम खोजें',
    trackEarnings: 'कमाई का हिसाब',
    buildBetterFuture: 'बेहतर भविष्य बनाएं',
    workerDashboard: 'मेरा डैशबोर्ड',
    employerDashboard: 'नियोक्ता पोर्टल',
    forEmployers: 'नियोक्ताओं के लिए',
    adminPortal: 'कंट्रोल सेंटर',
    voiceAssistant: 'कामसाथी दोस्त (आवाज सहायक)',
    nearbyJobs: 'काम खोजें',
    workDiary: 'कार्य डायरी और कमाई',
    aiGuide: 'AI गाइड',
    attendance: 'दैनिक हाजिरी',
    earnings: 'कुल कमाई',
    pendingPayment: 'बकाया राशि',
    receivedPayment: 'प्राप्त भुगतान',
    govSchemes: 'सरकारी योजनाएं',
    learning: 'सीखें और आगे बढ़ें',
    safetyComplaints: 'सुरक्षा और सहायता',
    emergencySos: 'आपातकालीन मदद (SOS)',
    switchRole: 'डेमो प्रोफाइल',
    loginRegister: 'लॉगिन / शुरू करें',
    signIn: 'साइन इन',
    getStarted: 'शुरू करें',
    applyNow: 'आवेदन करें',
    postJob: 'नया काम डालें',
    perDay: '/ दिन',
    verifiedBadges: {
      mobile: 'मोबाइल सत्यापित',
      identity: 'पहचान सत्यापित (डिजिलॉकर)',
      business: 'व्यवसाय सत्यापित (GSTIN)',
      skills: 'हुनर सत्यापित (स्किल इंडिया)',
    },
    askDost: 'बोलकर या लिखकर सवाल पूछें...',
    startSpeaking: 'बोलने के लिए दबाएं',
    listening: 'आपकी आवाज सुनी जा रही है...',
  },
  kn: {
    tagline: 'ಕೆಲಸ ಹುಡುಕಿ. ಗಳಿಕೆ ಲೆಕ್ಕವಿಡಿ. ಉತ್ತಮ ಭವಿಷ್ಯ ನಿರ್ಮಿಸಿ.',
    hindiIdentity: 'ಕೆಲಸದ ಅವಕಾಶ, ಶ್ರಮಕ್ಕೆ ಗೌರವ, ಉತ್ತಮ ಭವಿಷ್ಯ.',
    findWork: 'ಕೆಲಸ ಹುಡುಕಿ',
    trackEarnings: 'ಗಳಿಕೆ ಲೆಕ್ಕ',
    buildBetterFuture: 'ಉತ್ತಮ ಭವಿಷ್ಯ ನಿರ್ಮಿಸಿ',
    workerDashboard: 'ಕಾರ್ಮಿಕ ಹಬ್',
    employerDashboard: 'ಉದ್ಯೋಗದಾತ ಪೋರ್ಟಲ್',
    forEmployers: 'ಉದ್ಯೋಗದಾತರಿಗೆ',
    adminPortal: 'ನಿರ್ವಹಣಾ ಕೇಂದ್ರ',
    voiceAssistant: 'ಕಾಮ್‌ಸಾಥಿ ದೋಸ್ತ್ (ಧ್ವನಿ AI)',
    nearbyJobs: 'ಕೆಲಸ ಹುಡುಕಿ',
    workDiary: 'ಕೆಲಸದ ಡೈರಿ & ಗಳಿಕೆ',
    aiGuide: 'AI ಮಾರ್ಗದರ್ಶಿ',
    attendance: 'ಹಾಜರಾತಿ',
    earnings: 'ಒಟ್ಟು ಗಳಿಕೆ',
    pendingPayment: 'ಬಾಕಿ ಮೊತ್ತ',
    receivedPayment: 'ಬಂದ ಮೊತ್ತ',
    govSchemes: 'ಸರ್ಕಾರಿ ಯೋಜನೆಗಳು',
    learning: 'ಕಲಿಯಿರಿ ಮತ್ತು ಬೆಳೆಯಿರಿ',
    safetyComplaints: 'ಸುರಕ್ಷತೆ ಮತ್ತು ನೆರವು',
    emergencySos: 'ತುರ್ತು ಸಹಾಯ (SOS)',
    switchRole: 'ಪ್ರೊಫೈಲ್ ಬದಲಾಯಿಸಿ',
    loginRegister: 'ಸೈನ್ ಇನ್ / ಪ್ರಾರಂಭಿಸಿ',
    signIn: 'ಸೈನ್ ಇನ್',
    getStarted: 'ಪ್ರಾರಂಭಿಸಿ',
    applyNow: 'ಅರ್ಜಿ ಸಲ್ಲಿಸಿ',
    postJob: 'ಕೆಲಸ ಪ್ರಕಟಿಸಿ',
    perDay: '/ ದಿನಕ್ಕೆ',
    verifiedBadges: {
      mobile: 'ಮೊಬೈಲ್ ಪರಿಶೀಲಿಸಲಾಗಿದೆ',
      identity: 'ಗುರುತು ಪರಿಶೀಲಿಸಲಾಗಿದೆ (ಡಿಜಿಲಾಕರ್)',
      business: 'ವ್ಯವಹಾರ ಪರಿಶೀಲಿಸಲಾಗಿದೆ (GSTIN)',
      skills: 'ಕೌಶಲ್ಯ ಪರಿಶೀಲಿಸಲಾಗಿದೆ',
    },
    askDost: 'ಧ್ವನಿ ಅಥವಾ ಪಠ್ಯದ ಮೂಲಕ ಕೇಳಿ...',
    startSpeaking: 'ಮಾತನಾಡಲು ಒತ್ತಿರಿ',
    listening: 'ಧ್ವನಿ ಆಲಿಸಲಾಗುತ್ತಿದೆ...',
  },
};

interface LanguageContextType {
  language: LanguageCode;
  setLanguage: (lang: LanguageCode) => void;
  t: Translations;
}

const LanguageContext = createContext<LanguageContextType | undefined>(undefined);

export const LanguageProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [language, setLanguageState] = useState<LanguageCode>('hi');

  const setLanguage = (lang: LanguageCode) => {
    setLanguageState(lang);
    localStorage.setItem('kaamsaathi_lang', lang);
  };

  useEffect(() => {
    const saved = localStorage.getItem('kaamsaathi_lang') as LanguageCode;
    if (saved && (saved === 'en' || saved === 'hi' || saved === 'kn')) {
      setLanguageState(saved);
    }
  }, []);

  return (
    <LanguageContext.Provider value={{ language, setLanguage, t: dictionaries[language] }}>
      {children}
    </LanguageContext.Provider>
  );
};

export const useLanguage = () => {
  const ctx = useContext(LanguageContext);
  if (!ctx) throw new Error('useLanguage must be used within LanguageProvider');
  return ctx;
};
