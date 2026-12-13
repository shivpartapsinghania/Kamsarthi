import React, { useState, useEffect } from 'react';
import { useLanguage } from '../../context/LanguageContext.tsx';
import { useAuth } from '../../context/AuthContext.tsx';
import { askAiGuide } from '../../services/api.ts';
import { MEDIA_ASSETS } from '../../lib/mediaAssets.ts';
import {
  SafeImage,
  TradeRadarIllustration,
  WorkDiaryLedgerIllustration,
  SkillGrowthIllustration,
  SafetyShieldIllustration,
} from '../ui/MotionPrimitives.tsx';
import {
  BookOpen,
  Volume2,
  VolumeX,
  RotateCcw,
  CheckCircle2,
  ArrowRight,
  Sparkles,
  Send,
  GraduationCap,
  Award,
  HelpCircle,
  ChevronRight,
} from 'lucide-react';
import { LanguageCode } from '../../types/index.ts';

interface GuideTopic {
  id: string;
  order: number;
  visualType: 'radar' | 'diary' | 'skill' | 'safety';
  navigateTab: string;
  title: Record<LanguageCode, string>;
  summary: Record<LanguageCode, string>;
  steps: Record<LanguageCode, string[]>;
  example: Record<LanguageCode, string>;
  quiz: {
    question: Record<LanguageCode, string>;
    options: Record<LanguageCode, string[]>;
    correctIndex: number;
    explanation: Record<LanguageCode, string>;
  }[];
}

const GUIDE_TOPICS: GuideTopic[] = [
  {
    id: 'registration',
    order: 1,
    visualType: 'safety',
    navigateTab: 'dashboard',
    title: {
      en: '1. Registration',
      hi: '1. पंजीकरण (Registration)',
      kn: '1. ನೋಂದಣಿ (Registration)',
    },
    summary: {
      en: 'How to create your KaamSaathi account securely using mobile verification or email without sharing raw Aadhaar numbers publicly.',
      hi: 'बिना सार्वजनिक रूप से आधार नंबर साझा किए मोबाइल या ईमेल से सुरक्षित कामसाथी खाता कैसे बनाएं।',
      kn: 'ಸಾರ್ವಜನಿಕವಾಗಿ ಆಧಾರ್ ಸಂಖ್ಯೆ ಹಂಚಿಕೊಳ್ಳದೆ ಮೊಬೈಲ್ ಅಥವಾ ಇಮೇಲ್ ಮೂಲಕ ಸುರಕ್ಷಿತ ಕಾಮ್‌ಸಾಥಿ ಖಾತೆ ತೆರೆಯುವುದು ಹೇಗೆ.',
    },
    steps: {
      en: [
        'Tap "Sign In" at the top right and select Worker or Employer.',
        'Verify your mobile number via OTP or sign in with your password.',
        'Never share OTP codes or bank PINs with anyone posing as support.',
      ],
      hi: [
        'ऊपर दाईं ओर "Sign In" दबाएं और वर्कर या एम्प्लॉयर चुनें।',
        'OTP या पासवर्ड से अपना खाता सत्यापित करें।',
        'कभी भी अपना OTP या बैंक पिन किसी अनजान व्यक्ति को न बताएं।',
      ],
      kn: [
        'ಮೇಲಿನ ಬಲಭಾಗದಲ್ಲಿ "Sign In" ಒತ್ತಿ ವರ್ಕರ್ ಅಥವಾ ಎಂಪ್ಲಾಯರ್ ಆಯ್ಕೆಮಾಡಿ.',
        'OTP ಅಥವಾ ಪಾಸ್‌ವರ್ಡ್ ಮೂಲಕ ನಿಮ್ಮ ಖಾತೆಯನ್ನು ದೃಢೀಕರಿಸಿ.',
        'ಯಾರಿಗೂ ನಿಮ್ಮ OTP ಅಥವಾ ಬ್ಯಾಂಕ್ ಪಿನ್ ನೀಡಬೇಡಿ.',
      ],
    },
    example: {
      en: 'Example: Ramesh registers as an Electrician in Bengaluru. Only masked phone digits (+91 ******8910) appear to employers.',
      hi: 'उदाहरण: रमेश बेंगलुरु में इलेक्ट्रीशियन के रूप में पंजीकरण करते हैं। नियोक्ता को केवल आंशिक मोबाइल नंबर (+91 ******8910) दिखता है।',
      kn: 'ಉದಾಹರಣೆ: ರಮೇಶ್ ಬೆಂಗಳೂರಿನಲ್ಲಿ ಎಲೆಕ್ಟ್ರಿಷಿಯನ್ ಆಗಿ ನೋಂದಾಯಿಸುತ್ತಾರೆ. ಗುತ್ತಿಗೆದಾರರಿಗೆ ಭಾಗಶಃ ಸಂಖ್ಯೆ (+91 ******8910) ಮಾತ್ರ ಕಾಣಿಸುತ್ತದೆ.',
    },
    quiz: [
      {
        question: {
          en: 'Should you ever tell someone your login OTP over a phone call?',
          hi: 'क्या आपको कभी किसी को फोन कॉल पर अपना लॉगिन OTP बताना चाहिए?',
          kn: 'ಫೋನ್ ಕರೆಯಲ್ಲಿ ಯಾರಿಗಾದರೂ ನಿಮ್ಮ ಲಾಗಿನ್ OTP ಹೇಳಬಹುದೇ?',
        },
        options: {
          en: ['Yes, if they say they are a contractor', 'No, never share OTP or PIN with anyone'],
          hi: ['हाँ, अगर वे ठेकेदार बोलें', 'नहीं, OTP या पिन कभी किसी से साझा न करें'],
          kn: ['ಹೌದು, ಗುತ್ತಿಗೆದಾರರು ಕೇಳಿದರೆ', 'ಇಲ್ಲ, ಯಾರೊಂದಿಗೂ OTP ಹಂಚಿಕೊಳ್ಳಬೇಡಿ'],
        },
        correctIndex: 1,
        explanation: {
          en: 'KaamSaathi staff and genuine employers never ask for your OTP or UPI PIN.',
          hi: 'कामसाथी टीम और असली नियोक्ता कभी आपका OTP या UPI पिन नहीं मांगते।',
          kn: 'ಕಾಮ್‌ಸಾಥಿ ಸಿಬ್ಬಂದಿ ಅಥವಾ ನಿಜವಾದ ಗುತ್ತಿಗೆದಾರರು ಎಂದಿಗೂ ನಿಮ್ಮ OTP ಕೇಳುವುದಿಲ್ಲ.',
        },
      },
    ],
  },
  {
    id: 'profile_completion',
    order: 2,
    visualType: 'safety',
    navigateTab: 'dashboard',
    title: {
      en: '2. Profile Completion',
      hi: '2. प्रोफ़ाइल पूरा करना',
      kn: '2. ಪ್ರೊಫೈಲ್ ಪೂರ್ಣಗೊಳಿಸುವುದು',
    },
    summary: {
      en: 'Add your core trade, years of experience, preferred city, and expected daily wage so job matching ranks accurate sites for you.',
      hi: 'अपना मुख्य काम, अनुभव के वर्ष, शहर और अपेक्षित दैनिक मजदूरी दर्ज करें ताकि सही काम मिल सके।',
      kn: 'ನಿಮ್ಮ ಮುಖ್ಯ ಕೆಲಸ, ಅನುಭವ, ನಗರ ಮತ್ತು ನಿರೀಕ್ಷಿತ ದಿನಗೂಲಿ ಸೇರಿಸಿ ಸರಿಯಾದ ಕೆಲಸ ಹುಡುಕಿ.',
    },
    steps: {
      en: [
        'Choose your exact trade (Plumber, Electrician, Carpenter, Mason, Painter, Welder).',
        'Set your honest expected daily wage and availability status.',
        'Upload verified trade certificates in private Documents when ready.',
      ],
      hi: [
        'अपना सही ट्रेड चुनें (प्लंबर, इलेक्ट्रीशियन, बढ़ई, राजमिस्त्री, पेंटर, वेल्डर)।',
        'अपनी सही दैनिक मजदूरी और उपलब्धता सेट करें।',
        'ज़रूरत पड़ने पर सुरक्षित दस्तावेज़ अनुभाग में कौशल प्रमाणपत्र जोड़ें।',
      ],
      kn: [
        'ನಿಮ್ಮ ನಿಖರವಾದ ಕೆಲಸವನ್ನು ಆಯ್ಕೆಮಾಡಿ (ಪ್ಲಂಬರ್, ಎಲೆಕ್ಟ್ರಿಷಿಯನ್, ಕಾರ್ಪೆಂಟರ್, ಮೇಸನ್).',
        'ನಿಮ್ಮ ನಿರೀಕ್ಷಿತ ದಿನಗೂಲಿ ಮತ್ತು ಲಭ್ಯತೆಯನ್ನು ನಮೂದಿಸಿ.',
        'ಲಭ್ಯವಿದ್ದರೆ ಪ್ರಮಾಣಪತ್ರಗಳನ್ನು ಸುರಕ್ಷಿತವಾಗಿ ಅಪ್‌ಲೋಡ್ ಮಾಡಿ.',
      ],
    },
    example: {
      en: 'Example: Listing "MCB Wiring & Earthing" with 4 years experience boosts your match score on electrical site posts.',
      hi: 'उदाहरण: "MCB वायरिंग व अर्थिंग" और 4 साल का अनुभव जोड़ने से इलेक्ट्रिकल काम में उच्च मैच स्कोर मिलता है।',
      kn: 'ಉದಾಹರಣೆ: "MCB ವೈರಿಂಗ್" ಮತ್ತು 4 ವರ್ಷದ ಅನುಭವ ನಮೂದಿಸಿದರೆ ಉತ್ತಮ ಮ್ಯಾಚ್ ಸ್ಕೋರ್ ಸಿಗುತ್ತದೆ.',
    },
    quiz: [
      {
        question: {
          en: 'Why does adding your exact trade and daily wage expectation help?',
          hi: 'अपना सही ट्रेड और अपेक्षित मजदूरी जोड़ने से क्या लाभ होता है?',
          kn: 'ನಿಮ್ಮ ನಿಖರ ಕೆಲಸ ಮತ್ತು ದಿನಗೂಲಿ ಸೇರಿಸುವುದರಿಂದ ಏನು ಲಾಭ?',
        },
        options: {
          en: ['It recommends higher-fit jobs near your PIN code', 'It shares your personal bank balance publicly'],
          hi: ['यह आपके पिन कोड के पास सही काम दिखाता है', 'यह आपका बैंक बैलेंस दिखाता है'],
          kn: ['ನಿಮ್ಮ ಪಿನ್ ಕೋಡ್ ಹತ್ತಿರದ ಸರಿಯಾದ ಕೆಲಸ ತೋರಿಸುತ್ತದೆ', 'ಬ್ಯಾಂಕ್ ಬ್ಯಾಲೆನ್ಸ್ ತೋರಿಸುತ್ತದೆ'],
        },
        correctIndex: 0,
        explanation: {
          en: 'KaamSaathi matching compares trade skill, experience, distance, and wage expectation.',
          hi: 'कामसाथी मैचिंग आपके कौशल, अनुभव, दूरी और मजदूरी के आधार पर सुझाव देती है।',
          kn: 'ಕಾಮ್‌ಸಾಥಿ ಕೌಶಲ್ಯ, ಅನುಭವ, ದೂರ ಮತ್ತು ವೇತನದ ಆಧಾರದ ಮೇಲೆ ಕೆಲಸ ಸೂಚಿಸುತ್ತದೆ.',
        },
      },
    ],
  },
  {
    id: 'job_searching',
    order: 3,
    visualType: 'radar',
    navigateTab: 'jobs',
    title: {
      en: '3. Job Searching',
      hi: '3. नजदीकी काम खोजना',
      kn: '3. ಕೆಲಸ ಹುಡುಕುವುದು',
    },
    summary: {
      en: 'Search open worksites by city, locality, PIN code, or optional GPS permission across 2 km, 5 km, 10 km, 20 km, or 50 km radii.',
      hi: 'शहर, क्षेत्र, पिन कोड या वैकल्पिक GPS अनुमति से 2 से 50 किमी के दायरे में सत्यापित काम खोजें।',
      kn: 'ನಗರ, ಪ್ರದೇಶ, ಪಿನ್ ಕೋಡ್ ಅಥವಾ ಐಚ್ಛಿಕ GPS ಮೂಲಕ 2 ಕಿಮೀ ಇಂದ 50 ಕಿಮೀ ವರೆಗೆ ಕೆಲಸ ಹುಡುಕಿ.',
    },
    steps: {
      en: [
        'Open "Find Jobs" and enter your PIN code (e.g. 560066) or choose a locality hub.',
        'Select your travel radius (2 km to 50 km) and filter by trade or payment structure.',
        'Notice clear labels distinguishing Sample Reference Listings vs Live Verified Employers.',
      ],
      hi: [
        '"Find Jobs" खोलें और अपना पिन कोड (जैसे 560066) या क्षेत्र चुनें।',
        'दूरी सीमा (2 किमी से 50 किमी) और ट्रेड फ़िल्टर लगाएं।',
        'सैंपल लिस्टिंग और लाइव सत्यापित नियोक्ता के बीच स्पष्ट लेबल ज़रूर देखें।',
      ],
      kn: [
        '"Find Jobs" ತೆರೆದು ನಿಮ್ಮ ಪಿನ್ ಕೋಡ್ (ಉದಾ: 560066) ಅಥವಾ ಪ್ರದೇಶ ನಮೂದಿಸಿ.',
        'ದೂರ (2 ಕಿಮೀ - 50 ಕಿಮೀ) ಮತ್ತು ಕೆಲಸದ ವಿಧ ಆಯ್ಕೆಮಾಡಿ.',
        'ಮಾದರಿ ಜಾಹೀರಾತು ಮತ್ತು ನೈಜ ಉದ್ಯೋಗಗಳ ನಡುವಿನ ಲೇಬಲ್ ಗಮನಿಸಿ.',
      ],
    },
    example: {
      en: 'Example: Selecting "Peenya Industrial Area" + "10 km" shows distance in km and clear site landmarks before you travel.',
      hi: 'उदाहरण: "पीन्या इंडस्ट्रियल एरिया" और "10 किमी" चुनने पर जाने से पहले दूरी और लैंडमार्क दिख जाता है।',
      kn: 'ಉದಾಹರಣೆ: "ಪೀಣ್ಯ" ಮತ್ತು "10 ಕಿಮೀ" ಆಯ್ಕೆ ಮಾಡಿದರೆ ಪ್ರಯಾಣದ ಮೊದಲೆ ದೂರ ಮತ್ತು ಸ್ಥಳ ತಿಳಿಯುತ್ತದೆ.',
    },
    quiz: [
      {
        question: {
          en: 'Do you have to enable GPS to search jobs by PIN code?',
          hi: 'क्या पिन कोड से काम खोजने के लिए GPS चालू करना अनिवार्य है?',
          kn: 'ಪಿನ್ ಕೋಡ್ ಮೂಲಕ ಕೆಲಸ ಹುಡುಕಲು GPS ಕಡ್ಡಾಯವೇ?',
        },
        options: {
          en: ['Yes, mandatory always', 'No, GPS is optional; PIN code and city search always work'],
          hi: ['हाँ, हमेशा ज़रूरी है', 'नहीं, GPS वैकल्पिक है; पिन कोड से हमेशा खोज सकते हैं'],
          kn: ['ಹೌದು, ಕಡ್ಡಾಯ', 'ಇಲ್ಲ, GPS ಐಚ್ಛಿಕ; ಪಿನ್ ಕೋಡ್ ಮೂಲಕ ಯಾವಾಗಲೂ ಹುಡುಕಬಹುದು'],
        },
        correctIndex: 1,
        explanation: {
          en: 'Your location is only requested with your explicit consent; manual city/PIN filters always work.',
          hi: 'GPS केवल आपकी स्पष्ट अनुमति से उपयोग होता है; पिन कोड व शहर फ़िल्टर बिना GPS भी काम करते हैं।',
          kn: 'GPS ನಿಮ್ಮ ಅನುಮತಿಯೊಂದಿಗೆ ಮಾತ್ರ ಬಳಸಲಾಗುತ್ತದೆ; ಪಿನ್ ಕೋಡ್ ಹುಡುಕಾಟ ಯಾವಾಗಲೂ ಕೆಲಸ ಮಾಡುತ್ತದೆ.',
        },
      },
    ],
  },
  {
    id: 'applying_jobs',
    order: 4,
    visualType: 'radar',
    navigateTab: 'jobs',
    title: {
      en: '4. Applying for Jobs',
      hi: '4. काम के लिए आवेदन करना',
      kn: '4. ಕೆಲಸಕ್ಕೆ ಅರ್ಜಿ ಸಲ್ಲಿಸುವುದು',
    },
    summary: {
      en: 'Send a clear application with your proposed daily wage bid and availability note directly to verified employers.',
      hi: 'अपनी दैनिक मजदूरी दर और उपलब्धता के साथ सत्यापित नियोक्ता को सीधा आवेदन भेजें।',
      kn: 'ನಿಮ್ಮ ದಿನಗೂಲಿ ದರ ಮತ್ತು ಲಭ್ಯತೆಯ ವಿವರಗಳೊಂದಿಗೆ ನೇರವಾಗಿ ಅರ್ಜಿ ಸಲ್ಲಿಸಿ.',
    },
    steps: {
      en: [
        'Inspect wage rate, duration, working hours, and perks (food, transport, safety gear).',
        'Tap "Apply Now", confirm your proposed wage bid, and add a short experience note.',
        'Track whether your application is Applied, Shortlisted, or Hired inside Worker Hub.',
      ],
      hi: [
        'मजदूरी, काम के घंटे, अवधि और सुविधाएं (भोजन, यात्रा, सुरक्षा गियर) जांचें।',
        '"Apply Now" दबाएं, अपनी मजदूरी बोली और अनुभव लिखें।',
        'अपने वर्कर डैशबोर्ड में आवेदन की स्थिति (Shortlisted / Hired) देखें।',
      ],
      kn: [
        'ದಿನಗೂಲಿ, ಕೆಲಸದ ಸಮಯ, ಅವಧಿ ಮತ್ತು ಸೌಲಭ್ಯಗಳನ್ನು (ಊಟ, ಸುರಕ್ಷತಾ ಕಿಟ್) ಪರಿಶೀಲಿಸಿ.',
        '"Apply Now" ಒತ್ತಿ ನಿಮ್ಮ ದಿನಗೂಲಿ ದರ ಮತ್ತು ಅನುಭವ ಬರೆಯಿರಿ.',
        'ನಿಮ್ಮ ಡ್ಯಾಶ್‌ಬೋರ್ಡ್‌ನಲ್ಲಿ ಅರ್ಜಿಯ ಸ್ಥಿತಿ ನೋಡಿ.',
      ],
    },
    example: {
      en: 'Example: Mentioning "Own multimeter and insulated pliers ready, can join tomorrow" increases shortlist rate.',
      hi: 'उदाहरण: "अपना मल्टीमीटर और टूल किट है, कल से काम शुरू कर सकता हूँ" लिखने से चयन तेज़ होता है।',
      kn: 'ಉದಾಹರಣೆ: "ಸ್ವಂತ ಟೂಲ್ ಕಿಟ್ ಇದೆ, ನಾಳೆಯೇ ಕೆಲಸಕ್ಕೆ ಬರಬಲ್ಲೆ" ಎಂದು ಬರೆಯುವುದು ಸಹಕಾರಿ.',
    },
    quiz: [
      {
        question: {
          en: 'Should you pay any registration fee to apply for a job on KaamSaathi?',
          hi: 'क्या कामसाथी पर आवेदन करने के लिए कोई शुल्क देना होता है?',
          kn: 'ಕಾಮ್‌ಸಾಥಿಯಲ್ಲಿ ಅರ್ಜಿ ಸಲ್ಲಿಸಲು ಯಾವುದೇ ಶುಲ್ಕ ಕಟ್ಟಬೇಕೇ?',
        },
        options: {
          en: ['Never — applying to jobs on KaamSaathi is free', 'Yes, ₹500 deposit is normal'],
          hi: ['कभी नहीं — कामसाथी पर आवेदन बिल्कुल मुफ्त है', 'हाँ, ₹500 जमा करना सामान्य है'],
          kn: ['ಎಂದಿಗೂ ಇಲ್ಲ — ಅರ್ಜಿ ಸಲ್ಲಿಸುವುದು ಸಂಪೂರ್ಣ ಉಚಿತ', 'ಹೌದು, ₹500 ಮುಂಗಡ ನೀಡಬೇಕು'],
        },
        correctIndex: 0,
        explanation: {
          en: 'Any listing demanding upfront cash or uniform deposits is flagged as high risk. Report it immediately.',
          hi: 'अग्रिम पैसे या यूनिफॉर्म फीस मांगने वाला कोई भी विज्ञापन धोखाधड़ी हो सकता है। तुरंत रिपोर्ट करें।',
          kn: 'ಮುಂಗಡ ಹಣ ಕೇಳುವ ಯಾವುದೇ ಜಾಹೀರಾತು ವಂಚನೆಯಾಗಿರಬಹುದು. ತಕ್ಷಣ ದೂರು ನೀಡಿ.',
        },
      },
    ],
  },
  {
    id: 'employer_requirements',
    order: 5,
    visualType: 'radar',
    navigateTab: 'jobs',
    title: {
      en: '5. Employer Requirements',
      hi: '5. नियोक्ता की शर्तें समझना',
      kn: '5. ಗುತ್ತಿಗೆದಾರರ ಅಗತ್ಯಗಳನ್ನು ಓದುವುದು',
    },
    summary: {
      en: 'Check verification badges, exact worksite landmarks, shift timings, PPE gear promises, and wage type (daily vs piece-rate).',
      hi: 'सत्यापन बैज, साइट लैंडमार्क, शिफ्ट समय, सुरक्षा उपकरण और मजदूरी प्रकार (दैनिक या पीस-रेट) की जांच करें।',
      kn: 'ಪರಿಶೀಲನಾ ಬ್ಯಾಡ್ಜ್, ಕೆಲಸದ ಸ್ಥಳ, ಸಮಯ, ಸುರಕ್ಷತಾ ಕಿಟ್ ಮತ್ತು ವೇತನದ ವಿಧವನ್ನು ಪರೀಕ್ಷಿಸಿ.',
    },
    steps: {
      en: [
        'Confirm whether wage is Daily, Monthly Contract, or Piece Rate (per sq.ft / unit).',
        'Verify if safety helmets, boots, food, or site transport are provided by employer.',
        'Check GSTIN / Business Verification status shown on employer badge.',
      ],
      hi: [
        'जांचें कि मजदूरी दैनिक है, मासिक है या काम के हिसाब (पीस-रेट) से है।',
        'देखें कि हेलमेट, जूते, भोजन या आने-जाने की सुविधा नियोक्ता देगा या नहीं।',
        'नियोक्ता बैज पर बिजनेस सत्यापन स्थिति देखें।',
      ],
      kn: [
        'ವೇತನವು ದಿನಗೂಲಿಯೇ, ಮಾಸಿಕವೇ ಅಥವಾ ಪೀಸ್-ರೇಟ್ ಆಧಾರದ ಮೇಲಿದೆಯೇ ನೋಡಿ.',
        'ಹೆಲ್ಮೆಟ್, ಬೂಟು, ಊಟ ಅಥವಾ ಸಾರಿಗೆ ಸೌಲಭ್ಯ ಇದೆಯೇ ಖಚಿತಪಡಿಸಿ.',
        'ಉದ್ಯೋಗದಾತರ ವ್ಯಾಪಾರ ಪರಿಶೀಲನೆ ಸ್ಥಿತಿ ಗಮನಿಸಿ.',
      ],
    },
    example: {
      en: 'Example: A ₹900/day painting job with "Safety PPE + Food" saves ₹150–₹200 in daily out-of-pocket costs.',
      hi: 'उदाहरण: "सुरक्षा गियर + भोजन" के साथ ₹900/दिन का काम रोज़ ₹150–₹200 की बचत कराता है।',
      kn: 'ಉದಾಹರಣೆ: "PPE + ಊಟ" ಸೌಲಭ್ಯವಿರುವ ₹900/ದಿನದ ಕೆಲಸವು ದಿನಕ್ಕೆ ₹150–₹200 ಉಳಿಸುತ್ತದೆ.',
    },
    quiz: [
      {
        question: {
          en: 'Before accepting a Piece-Rate job, what must you clarify?',
          hi: 'पीस-रेट काम स्वीकार करने से पहले क्या स्पष्ट करना ज़रूरी है?',
          kn: 'ಪೀಸ್-ರೇಟ್ ಕೆಲಸ ಒಪ್ಪಿಕೊಳ್ಳುವ ಮೊದಲು ಏನು ಸ್ಪಷ್ಟಪಡಿಸಬೇಕು?',
        },
        options: {
          en: ['Exact rate per sq.ft/unit and measurement method', 'Nothing, guess after finishing work'],
          hi: ['प्रति वर्ग फुट/यूनिट दर और मापने का तरीका', 'कुछ नहीं, काम खत्म होने पर पूछेंगे'],
          kn: ['ಪ್ರತಿ ಚದರ ಅಡಿ ದರ ಮತ್ತು ಅಳತೆ ವಿಧಾನ', 'ಏನೂ ಬೇಡ, ಕೆಲಸ ಮುಗಿದ ಮೇಲೆ ನೋಡೋಣ'],
        },
        correctIndex: 0,
        explanation: {
          en: 'Agreeing unit measurements beforehand prevents unfair deductions after completion.',
          hi: 'पहले से माप व दर तय करने से काम के बाद कटौती विवाद से बचा जाता है।',
          kn: 'ಮೊದಲೇ ಅಳತೆ ಮತ್ತು ದರ ನಿಗದಿ ಮಾಡುವುದರಿಂದ ನಂತರದ ವೇತನ ವಿವಾದ ತಪ್ಪುತ್ತದೆ.',
        },
      },
    ],
  },
  {
    id: 'wage_negotiation',
    order: 6,
    visualType: 'diary',
    navigateTab: 'diary',
    title: {
      en: '6. Wage Negotiation',
      hi: '6. सही मजदूरी मोलभाव',
      kn: '6. ನ್ಯಾಯಯುತ ವೇತನ ಮಾತುಕತೆ',
    },
    summary: {
      en: 'Use local benchmark rates, skill proof, and overtime multipliers fairly before starting a site contract.',
      hi: 'काम शुरू करने से पहले क्षेत्र के मानक रेट, अपने कौशल और ओवरटाइम दर के साथ सम्मानपूर्वक बात करें।',
      kn: 'ಕೆಲಸ ಆರಂಭಿಸುವ ಮೊದಲು ಸ್ಥಳೀಯ ದರ, ಕೌಶಲ್ಯ ಮತ್ತು ಓವರ್‌ಟೈಮ್ ಲೆಕ್ಕವನ್ನು ಸ್ಪಷ್ಟವಾಗಿ ಮಾತನಾಡಿ.',
    },
    steps: {
      en: [
        'Compare posted site wages across nearby jobs in Find Jobs before bidding.',
        'State your overtime hourly rule clearly (e.g. ₹100–₹150/hr beyond 8 hours).',
        'Confirm payment cycle upfront: daily evening settlement, weekly Saturday, or milestone.',
      ],
      hi: [
        'बोली लगाने से पहले आस-पास के काम की औसत दैनिक मजदूरी तुलना करें।',
        '8 घंटे से अधिक काम पर ओवरटाइम दर (जैसे ₹100–₹150/घंटा) पहले ही तय करें।',
        'भुगतान का समय तय करें: रोज़ शाम, साप्ताहिक शनिवार या कार्य चरण।',
      ],
      kn: [
        'ಬಿಡ್ ಮಾಡುವ ಮೊದಲು ಹತ್ತಿರದ ಇತರ ಕೆಲಸಗಳ ದರವನ್ನು ಹೋಲಿಸಿ ನೋಡಿ.',
        '8 ಗಂಟೆಗಳ ನಂತರದ ಓವರ್‌ಟೈಮ್ ದರವನ್ನು ಮುಂಚಿತವಾಗಿ ತಿಳಿಸಿ.',
        'ಹಣ ಪಾವತಿ ದಿನವನ್ನು (ದೈನಂದಿನ ಅಥವಾ ವಾರಕ್ಕೊಮ್ಮೆ) ನಿಗದಿಪಡಿಸಿ.',
      ],
    },
    example: {
      en: 'Example: Base ₹850 for 8 hours + 2 hrs overtime at ₹125/hr = ₹1,100 total earned recorded in Work Diary.',
      hi: 'उदाहरण: 8 घंटे के ₹850 + 2 घंटे ओवरटाइम ₹125/घंटा = ₹1,100 कुल कमाई कार्य डायरी में दर्ज।',
      kn: 'ಉದಾಹರಣೆ: 8 ಗಂಟೆಗೆ ₹850 + 2 ಗಂಟೆ ಓವರ್‌ಟೈಮ್ ₹125/ಗಂಟೆ = ಒಟ್ಟು ₹1,100 ಡೈರಿಯಲ್ಲಿ ದಾಖಲು.',
    },
    quiz: [
      {
        question: {
          en: 'When should overtime rate be discussed with the contractor?',
          hi: 'ठेकेदार से ओवरटाइम दर की बात कब करनी चाहिए?',
          kn: 'ಓವರ್‌ಟೈಮ್ ದರವನ್ನು ಗುತ್ತಿಗೆದಾರರೊಂದಿಗೆ ಯಾವಾಗ ಮಾತನಾಡಬೇಕು?',
        },
        options: {
          en: ['Before doing overtime work', 'One month later'],
          hi: ['ओवरटाइम शुरू करने से पहले', 'एक महीने बाद'],
          kn: ['ಓವರ್‌ಟೈಮ್ ಮಾಡುವ ಮೊದಲು', 'ಒಂದು ತಿಂಗಳ ನಂತರ'],
        },
        correctIndex: 0,
        explanation: {
          en: 'Clear verbal + Work Diary entry agreements protect both worker and employer.',
          hi: 'स्पष्ट सहमति और कार्य डायरी रिकॉर्ड दोनों पक्षों के अधिकार सुरक्षित रखते हैं।',
          kn: 'ಮುಂಚಿತ ಒಪ್ಪಂದ ಮತ್ತು ಡೈರಿ ದಾಖಲೆ ಇಬ್ಬರಿಗೂ ಸುರಕ್ಷತೆ ನೀಡುತ್ತದೆ.',
        },
      },
    ],
  },
  {
    id: 'attendance_recording',
    order: 7,
    visualType: 'diary',
    navigateTab: 'diary',
    title: {
      en: '7. Attendance Recording',
      hi: '7. हाजिरी दर्ज करना',
      kn: '7. ಹಾಜರಾತಿ ದಾಖಲಿಸುವುದು',
    },
    summary: {
      en: 'Log each shift date, employer/site name, regular hours, and overtime hours on the same evening—never rely on memory.',
      hi: 'हर शाम काम की तारीख, साइट का नाम, घंटे और ओवरटाइम दर्ज करें—याददाश्त के भरोसे न रहें।',
      kn: 'ಪ್ರತಿ ಸಂಜೆ ಕೆಲಸದ ದಿನಾಂಕ, ಸ್ಥಳ, ಗಂಟೆಗಳು ಮತ್ತು ಓವರ್‌ಟೈಮ್ ನಮೂದಿಸಿ—ನೆನಪಿನ ಮೇಲೆ ಅವಲಂಬಿಸಬೇಡಿ.',
    },
    steps: {
      en: [
        'Open Work Diary or ask KaamSaathi Dost in Hindi/Kannada/English.',
        'Check all numbers carefully on the confirmation card before tapping Save.',
        'Keep brief notes such as "3rd floor main panel wiring completed".',
      ],
      hi: [
        'कार्य डायरी खोलें या कामसाथी दोस्त को बोलकर ड्राफ्ट बनवाएं।',
        'सेव करने से पहले पुष्टिकरण कार्ड पर तारीख, घंटे और राशि ध्यान से जांचें।',
        'संक्षिप्त नोट लिखें, जैसे "तीसरी मंजिल मेन पैनल वायरिंग पूरी"।',
      ],
      kn: [
        'ವರ್ಕ್ ಡೈರಿ ತೆರೆಯಿರಿ ಅಥವಾ ಕಾಮ್‌ಸಾಥಿ ದೋಸ್ತ್‌ಗೆ ತಿಳಿಸಿ.',
        'ಸೇವ್ ಒತ್ತುವ ಮೊದಲು ದಿನಾಂಕ, ಗಂಟೆ ಮತ್ತು ದರವನ್ನು ಪರಿಶೀಲಿಸಿ.',
        'ಕೆಲಸದ ವಿವರವನ್ನು ಟಿಪ್ಪಣಿಯಲ್ಲಿ ಬರೆಯಿರಿ.',
      ],
    },
    example: {
      en: 'Example: KaamSaathi Dost drafts today’s shift for ₹800 but waits until YOU tap "Confirm & Save".',
      hi: 'उदाहरण: कामसाथी दोस्त ₹800 की हाजिरी तैयार करता है, पर आपके "Confirm & Save" दबाए बिना सेव नहीं करता।',
      kn: 'ಉದಾಹರಣೆ: ದೋಸ್ತ್ ನಿಮ್ಮ ಹಾಜರಾತಿ ಸಿದ್ಧಪಡಿಸುತ್ತದೆ, ಆದರೆ ನೀವು "Confirm & Save" ಒತ್ತುವವರೆಗೆ ಉಳಿಸುವುದಿಲ್ಲ.',
    },
    quiz: [
      {
        question: {
          en: 'Does KaamSaathi Dost save attendance without your confirmation?',
          hi: 'क्या कामसाथी दोस्त आपकी पुष्टि के बिना हाजिरी सेव करता है?',
          kn: 'ಕಾಮ್‌ಸಾಥಿ ದೋಸ್ತ್ ನಿಮ್ಮ ಒಪ್ಪಿಗೆ ಇಲ್ಲದೆ ಹಾಜರಾತಿ ಉಳಿಸುತ್ತದೆಯೇ?',
        },
        options: {
          en: ['Never — you always review and confirm first', 'Yes, automatically without asking'],
          hi: ['कभी नहीं — पहले आपकी पुष्टि अनिवार्य है', 'हाँ, बिना पूछे सेव करता है'],
          kn: ['ಎಂದಿಗೂ ಇಲ್ಲ — ನಿಮ್ಮ ದೃಢೀಕರಣ ಕಡ್ಡಾಯ', 'ಹೌದು, ತಾನಾಗಿಯೇ ಉಳಿಸುತ್ತದೆ'],
        },
        correctIndex: 0,
        explanation: {
          en: 'Consequential actions like saving attendance or wage entries always require your confirmation.',
          hi: 'हाजिरी और मजदूरी जैसे महत्वपूर्ण कार्य हमेशा आपकी पुष्टि के बाद ही दर्ज होते हैं।',
          kn: 'ಹಾಜರಾತಿ ಅಥವಾ ವೇತನ ದಾಖಲಿಸುವ ಮೊದಲು ನಿಮ್ಮ ಸ್ಪಷ್ಟ ಒಪ್ಪಿಗೆ ಕಡ್ಡಾಯ.',
        },
      },
    ],
  },
  {
    id: 'work_diary_upi',
    order: 8,
    visualType: 'diary',
    navigateTab: 'diary',
    title: {
      en: '8. Work Diary & UPI QR',
      hi: '8. कार्य डायरी व UPI QR भुगतान',
      kn: '8. ವರ್ಕ್ ಡೈರಿ ಮತ್ತು UPI QR ಪಾವತಿ',
    },
    summary: {
      en: 'Generate an instant UPI QR code directly inside Work Diary for any pending balance so contractors can scan and pay immediately.',
      hi: 'बकाया मजदूरी के लिए कार्य डायरी से तुरंत UPI QR कोड बनाएं ताकि नियोक्ता स्कैन करके सीधा भुगतान कर सके।',
      kn: 'ಬಾಕಿ ವೇತನಕ್ಕಾಗಿ ವರ್ಕ್ ಡೈರಿಯೊಳಗೆ ತಕ್ಷಣ UPI QR ಕೋಡ್ ರಚಿಸಿ ಹಣ ಪಡೆಯಿರಿ.',
    },
    steps: {
      en: [
        'In Work Diary, enter your UPI ID once (e.g. name@okaxis) or scan-ready payee info.',
        'Tap "Receive via UPI QR" beside any pending entry to display an exact-amount QR code.',
        'After payment arrives in your bank SMS/UPI app, record the received amount in your ledger.',
      ],
      hi: [
        'कार्य डायरी में एक बार अपनी UPI ID दर्ज करें।',
        'बकाया एंट्री के पास "Receive via UPI QR" दबाकर सटीक राशि का QR दिखाएं।',
        'बैंक में पैसा आने की पुष्टि के बाद "Record Payment" में राशि जोड़ें।',
      ],
      kn: [
        'ವರ್ಕ್ ಡೈರಿಯಲ್ಲಿ ನಿಮ್ಮ UPI ID ನಮೂದಿಸಿ.',
        'ಬಾಕಿ ಹಣದ ಪಕ್ಕ "Receive via UPI QR" ಒತ್ತಿ ನಿಖರ ಮೊತ್ತದ QR ತೋರಿಸಿ.',
        'ಬ್ಯಾಂಕ್ ಖಾತೆಗೆ ಹಣ ಬಂದ ನಂತರ ಪಾವತಿಯನ್ನು ದಾಖಲಿಸಿ.',
      ],
    },
    example: {
      en: 'Example: Pending ₹1,700 generates a UPI QR pre-filled for ₹1,700—no typing errors for the site supervisor.',
      hi: 'उदाहरण: ₹1,700 बकाया होने पर QR में ₹1,700 पहले से भरा दिखता है—नियोक्ता को अंक लिखने की गलती नहीं होती।',
      kn: 'ಉದಾಹರಣೆ: ₹1,700 ಬಾಕಿ ಇದ್ದರೆ QR ಕೋಡ್‌ನಲ್ಲಿ ₹1,700 ಮೊತ್ತ ಸ್ವಯಂಚಾಲಿತವಾಗಿ ತುಂಬಿರುತ್ತದೆ.',
    },
    quiz: [
      {
        question: {
          en: 'Do you ever share your UPI PIN to receive a payment via QR?',
          hi: 'क्या QR से पैसे प्राप्त करने के लिए UPI पिन डालना पड़ता है?',
          kn: 'QR ಮೂಲಕ ಹಣ ಪಡೆಯಲು ನಿಮ್ಮ UPI ಪಿನ್ ನಮೂದಿಸಬೇಕೇ?',
        },
        options: {
          en: ['Never! PIN is only for sending money, never for receiving', 'Yes, always enter PIN to receive money'],
          hi: ['कभी नहीं! पिन केवल पैसे भेजने के लिए होता है, लेने के लिए नहीं', 'हाँ, पैसे लेने के लिए भी पिन डालना होता है'],
          kn: ['ಎಂದಿಗೂ ಇಲ್ಲ! ಪಿನ್ ಕೇವಲ ಹಣ ಕಳುಹಿಸಲು ಮಾತ್ರ, ಪಡೆಯಲು ಅಲ್ಲ', 'ಹೌದು, ಹಣ ಪಡೆಯಲು ಪಿನ್ ಬೇಕು'],
        },
        correctIndex: 0,
        explanation: {
          en: 'Scammers trick users by asking them to enter UPI PIN to "receive" wages. Receiving requires zero PIN!',
          hi: 'ठग पैसे देने के बहाने पिन डालने को कहते हैं। पैसे प्राप्त करने के लिए कभी पिन नहीं लगता।',
          kn: 'ಹಣ ಪಡೆಯಲು ಎಂದಿಗೂ UPI ಪಿನ್ ಅಗತ್ಯವಿಲ್ಲ. ಪಿನ್ ಕೇಳಿದರೆ ಅದು ವಂಚನೆ!',
        },
      },
    ],
  },
  {
    id: 'earnings_tracking',
    order: 9,
    visualType: 'diary',
    navigateTab: 'diary',
    title: {
      en: '9. Earnings Tracking',
      hi: '9. कमाई और बकाया हिसाब',
      kn: '9. ಗಳಿಕೆ ಮತ್ತು ಬಾಕಿ ಲೆಕ್ಕ',
    },
    summary: {
      en: 'Monitor cumulative days worked, total earned wages, received advances, and remaining pending balance in real time.',
      hi: 'कुल काम के दिन, कुल कमाई, प्राप्त अग्रिम राशि और शेष बकाया एक साथ देखें।',
      kn: 'ಒಟ್ಟು ಕೆಲಸದ ದಿನಗಳು, ಒಟ್ಟು ಗಳಿಕೆ, ಮುಂಗಡ ಪಡೆದ ಹಣ ಮತ್ತು ಉಳಿದ ಬಾಕಿಯನ್ನು ನೈಜ ಸಮಯದಲ್ಲಿ ನೋಡಿ.',
    },
    steps: {
      en: [
        'Total Earned = Agreed Daily Wage + (Overtime Hours × Overtime Rate).',
        'Pending Balance = Total Earned − Verified Payments Received.',
        'Track Employer Confirmed vs Worker Reported status badges.',
      ],
      hi: [
        'कुल कमाई = दैनिक मजदूरी + (ओवरटाइम घंटे × ओवरटाइम दर)।',
        'बकाया राशि = कुल कमाई − प्राप्त भुगतान।',
        '"Employer Confirmed" और "Worker Reported" स्थिति की जांच करते रहें।',
      ],
      kn: [
        'ಒಟ್ಟು ಗಳಿಕೆ = ದಿನಗೂಲಿ + (ಓವರ್‌ಟೈಮ್ ಗಂಟೆಗಳು × ದರ).',
        'ಬಾಕಿ ಹಣ = ಒಟ್ಟು ಗಳಿಕೆ − ಪಡೆದ ಹಣ.',
        'ಗುತ್ತಿಗೆದಾರರು ದೃಢೀಕರಿಸಿದ ಸ್ಥಿತಿಯನ್ನು ಪರಿಶೀಲಿಸಿ.',
      ],
    },
    example: {
      en: 'Example: Worked 12 days at ₹750 = ₹9,000 earned. Received ₹5,000 advance. Work Diary clearly highlights ₹4,000 pending.',
      hi: 'उदाहरण: ₹750 × 12 दिन = ₹9,000 कमाई। ₹5,000 प्राप्त हुए। कार्य डायरी ₹4,000 बकाया स्पष्ट दिखाती है।',
      kn: 'ಉದಾಹರಣೆ: 12 ದಿನ × ₹750 = ₹9,000 ಗಳಿಕೆ. ₹5,000 ಪಡೆದರೆ ₹4,000 ಬಾಕಿ ಸ್ಪಷ್ಟವಾಗಿ ಕಾಣುತ್ತದೆ.',
    },
    quiz: [
      {
        question: {
          en: 'How does Work Diary calculate Pending Balance?',
          hi: 'कार्य डायरी बकाया राशि की गणना कैसे करती है?',
          kn: 'ವರ್ಕ್ ಡೈರಿ ಬಾಕಿ ಹಣವನ್ನು ಹೇಗೆ ಲೆಕ್ಕಹಾಕುತ್ತದೆ?',
        },
        options: {
          en: ['Total Earned minus Total Received', 'It uses random estimates'],
          hi: ['कुल कमाई में से प्राप्त भुगतान घटाकर', 'अंदाजे से संख्या दिखाती है'],
          kn: ['ಒಟ್ಟು ಗಳಿಕೆಯಿಂದ ಪಡೆದ ಹಣವನ್ನು ಕಳೆದು', 'ಅಂದಾಜು ಸಂಖ್ಯೆ ತೋರಿಸುತ್ತದೆ'],
        },
        correctIndex: 0,
        explanation: {
          en: 'All figures come directly from your stored ledger rows and recorded payment receipts.',
          hi: 'सभी आंकड़े सीधे आपके सुरक्षित डेटाबेस रिकॉर्ड और भुगतान रसीदों से निकलते हैं।',
          kn: 'ಎಲ್ಲಾ ಲೆಕ್ಕಗಳು ನಿಮ್ಮ ನೈಜ ಡೇಟಾಬೇಸ್ ದಾಖಲೆಗಳಿಂದ ಮಾತ್ರ ಬರುತ್ತವೆ.',
        },
      },
    ],
  },
  {
    id: 'payment_records',
    order: 10,
    visualType: 'diary',
    navigateTab: 'diary',
    title: {
      en: '10. Payment Record Understanding',
      hi: '10. भुगतान रसीद और रिकॉर्ड समझना',
      kn: '10. ಪಾವತಿ ದಾಖಲೆಗಳನ್ನು ಅರ್ಥಮಾಡಿಕೊಳ್ಳುವುದು',
    },
    summary: {
      en: 'Understand status labels (Worker Reported vs Employer Confirmed vs Disputed) and keep payment references safe for proof.',
      hi: 'भुगतान स्थिति (वर्कर रिपोर्टेड, नियोक्ता कन्फर्म्ड, विवादित) समझें और ट्रांजैक्शन नोट सुरक्षित रखें।',
      kn: 'ಪಾವತಿ ಸ್ಥಿತಿಗತಿಗಳನ್ನು (ದೃಢೀಕೃತ / ವಿವಾದಿತ) ತಿಳಿದುಕೊಂಡು ರಸೀದಿ ಉಲ್ಲೇಖಗಳನ್ನು ಉಳಿಸಿ.',
    },
    steps: {
      en: [
        'Each payment entry stores an idempotency key so duplicate button taps never double-count.',
        'Employers can confirm shift diaries from their Workforce SaaS Wages tab.',
        'If wages remain unpaid past promised date, attach diary logs inside Safety & Grievances.',
      ],
      hi: [
        'हर भुगतान एंट्री में यूनिक कुंजी होती है ताकि गलती से दो बार क्लिक होने पर भी दोहरी गिनती न हो।',
        'नियोक्ता अपने डैशबोर्ड से आपकी हाजिरी कन्फर्म कर सकते हैं।',
        'भुगतान अटकने पर कार्य डायरी के साक्ष्य के साथ शिकायत दर्ज करें।',
      ],
      kn: [
        'ಪ್ರತಿ ಪಾವತಿಗೆ ಪ್ರತ್ಯೇಕ ಕೀ ಇರುತ್ತದೆ, ಆದ್ದರಿಂದ ಎರಡು ಬಾರಿ ಲೆಕ್ಕವಾಗುವುದಿಲ್ಲ.',
        'ಗುತ್ತಿಗೆದಾರರು ತಮ್ಮ ಪೋರ್ಟಲ್‌ನಿಂದ ಹಾಜರಾತಿಯನ್ನು ದೃಢೀಕರಿಸಬಹುದು.',
        'ಹಣ ಪಾವತಿಯಾಗದಿದ್ದರೆ ಡೈರಿ ದಾಖಲೆಯೊಂದಿಗೆ ದೂರು ಸಲ್ಲಿಸಿ.',
      ],
    },
    example: {
      en: 'Example: Keeping a note like "UPI Ref 421988210 · Saturday Settlement" resolves 90% of contractor tally confusion.',
      hi: 'उदाहरण: "UPI Ref 421988210 · शनिवार भुगतान" नोट रखने से हिसाब की 90% उलझन खत्म हो जाती है।',
      kn: 'ಉದಾಹರಣೆ: "UPI Ref 421988210" ಎಂದು ಬರೆದಿಡುವುದರಿಂದ ಲೆಕ್ಕದ ಗೊಂದಲ ತಪ್ಪುತ್ತದೆ.',
    },
    quiz: [
      {
        question: {
          en: 'What makes a wage claim strong during a labour dispute review?',
          hi: 'मजदूरी विवाद की समीक्षा में कौन-सा सबूत सबसे मजबूत होता है?',
          kn: 'ವೇತನ ವಿವಾದದಲ್ಲಿ ಯಾವ ಪುರಾವೆ ಅತ್ಯಂತ ಬಲವಾಗಿರುತ್ತದೆ?',
        },
        options: {
          en: ['Dated attendance diary + UPI/bank references + employer name', 'No dates or records'],
          hi: ['तारीखवार हाजिरी डायरी + UPI/बैंक संदर्भ + नियोक्ता का नाम', 'बिना किसी तारीख या रिकॉर्ड के'],
          kn: ['ದಿನಾಂಕ ಸಹಿತ ಹಾಜರಾತಿ ಡೈರಿ + UPI ದಾಖಲೆ + ಗುತ್ತಿಗೆದಾರರ ಹೆಸರು', 'ಯಾವುದೇ ದಾಖಲೆ ಇಲ್ಲದಿರುವುದು'],
        },
        correctIndex: 0,
        explanation: {
          en: 'Timestamped records and payment checksums allow Welfare Officers to act quickly and fairly.',
          hi: 'तारीख और समय वाले रिकॉर्ड से अधिकारी निष्पक्ष व तेज़ कार्रवाई कर पाते हैं।',
          kn: 'ಸಮಯ ಮುದ್ರಿತ ದಾಖಲೆಗಳು ಅಧಿಕಾರಿಗಳಿಗೆ ನ್ಯಾಯಯುತ ಕ್ರಮ ಕೈಗೊಳ್ಳಲು ನೆರವಾಗುತ್ತವೆ.',
        },
      },
    ],
  },
  {
    id: 'govt_schemes',
    order: 11,
    visualType: 'safety',
    navigateTab: 'schemes',
    title: {
      en: '11. Government Schemes',
      hi: '11. सरकारी योजनाएं व अधिकार',
      kn: '11. ಸರ್ಕಾರಿ ಯೋಜನೆಗಳು ಮತ್ತು ಸೌಲಭ್ಯಗಳು',
    },
    summary: {
      en: 'Check central and state schemes such as e-Shram, PM-SYM Pension, Ayushman Bharat, and Karnataka BOCW benefits directly from verified .gov.in portals.',
      hi: 'ई-श्रम, पीएम-एसवाईएम पेंशन, आयुष्मान भारत और कर्नाटक BOCW कल्याण बोर्ड की योजनाएं सीधे सरकारी पोर्टल से देखें।',
      kn: 'ಇ-ಶ್ರಮ್, ಪಿಎಂ-ಎಸ್‌ವೈಎಂ ಪಿಂಚಣಿ, ಆಯುಷ್ಮಾನ್ ಭಾರತ್ ಮತ್ತು ಕರ್ನಾಟಕ BOCW ಸೌಲಭ್ಯಗಳನ್ನು ಅಧಿಕೃತ ಜಾಲತಾಣಗಳಿಂದ ಪರಿಶೀಲಿಸಿ.',
    },
    steps: {
      en: [
        'Filter schemes by State (Karnataka / All India), Category, and your Trade.',
        'Check Required Documents list and Eligibility rules carefully.',
        'Always verify "Last Verified" timestamps and follow only official .gov.in application links.',
      ],
      hi: [
        'योजना केंद्र में राज्य (कर्नाटक / अखिल भारतीय), श्रेणी और ट्रेड चुनें।',
        'पात्रता शर्तें और आवश्यक दस्तावेज़ ध्यान से पढ़ें।',
        '"Last Verified" तारीख जांचें और केवल आधिकारिक .gov.in लिंक पर ही आवेदन करें।',
      ],
      kn: [
        'ರಾಜ್ಯ (ಕರ್ನಾಟಕ / ಅಖಿಲ ಭಾರತ), ವರ್ಗ ಮತ್ತು ವೃತ್ತಿಯ ಪ್ರಕಾರ ಹುಡುಕಿ.',
        'ಅರ್ಹತೆ ಮತ್ತು ಅಗತ್ಯ ದಾಖಲೆಗಳ ಪಟ್ಟಿಯನ್ನು ಓದಿ.',
        'ಯಾವಾಗಲೂ ಅಧಿಕೃತ .gov.in ಲಿಂಕ್‌ಗಳ ಮೂಲಕವೇ ಅರ್ಜಿ ಸಲ್ಲಿಸಿ.',
      ],
    },
    example: {
      en: 'Example: Registered Karnataka construction workers (KBOCWWB) can claim toolkits, maternity, education, and accident coverage.',
      hi: 'उदाहरण: पंजीकृत कर्नाटक निर्माण श्रमिक (KBOCWWB) टूलकिट, शिक्षा सहायता व दुर्घटना बीमा पा सकते हैं।',
      kn: 'ಉದಾಹರಣೆ: ನೋಂದಾಯಿತ ಕರ್ನಾಟಕ ಕಟ್ಟಡ ಕಾರ್ಮಿಕರು (KBOCWWB) ಟೂಲ್‌ಕಿಟ್, ಶಿಕ್ಷಣ ಮತ್ತು ವಿಮಾ ನೆರವು ಪಡೆಯಬಹುದು.',
    },
    quiz: [
      {
        question: {
          en: 'How can you recognize an official Indian government portal URL?',
          hi: 'आप असली भारतीय सरकारी वेबसाइट की पहचान कैसे कर सकते हैं?',
          kn: 'ಅಧಿಕೃತ ಭಾರತೀಯ ಸರ್ಕಾರಿ ವೆಬ್‌ಸೈಟ್ ಅನ್ನು ಹೇಗೆ ಗುರುತಿಸುವುದು?',
        },
        options: {
          en: ['Ends cleanly with .gov.in or .nic.in', 'Random personal blog or WhatsApp forward link'],
          hi: ['जिसका पता .gov.in या .nic.in पर समाप्त होता है', 'कोई भी व्हाट्सएप फॉरवर्ड लिंक'],
          kn: ['.gov.in ಅಥವಾ .nic.in ನೊಂದಿಗೆ ಕೊನೆಗೊಳ್ಳುವ ವೆಬ್‌ಸೈಟ್', 'ಯಾವುದೋ ವಾಟ್ಸಾಪ್ ಲಿಂಕ್'],
        },
        correctIndex: 0,
        explanation: {
          en: 'KaamSaathi flags non-government links and surfaces source verification dates on every circular.',
          hi: 'कामसाथी हर योजना कार्ड पर सत्यापित सरकारी स्रोत और तारीख स्पष्ट दिखाता है।',
          kn: 'ಕಾಮ್‌ಸಾಥಿ ಪ್ರತಿ ಯೋಜನೆಯಲ್ಲೂ ಅಧಿಕೃತ ಮೂಲ ಮತ್ತು ಪರಿಶೀಲಿಸಿದ ದಿನಾಂಕ ತೋರಿಸುತ್ತದೆ.',
        },
      },
    ],
  },
  {
    id: 'fraud_prevention',
    order: 12,
    visualType: 'safety',
    navigateTab: 'safety',
    title: {
      en: '12. Online Fraud Prevention',
      hi: '12. ऑनलाइन ठगी और फर्जी नौकरी से बचाव',
      kn: '12. ಆನ್‌ಲೈನ್ ವಂಚನೆ ತಡೆಗಟ್ಟುವಿಕೆ',
    },
    summary: {
      en: 'Spot red flags instantly: advance security deposits, fake Aadhaar verification fees, UPI collect PIN scams, and absurdly inflated wages.',
      hi: 'खतरे के संकेत पहचानें: नौकरी से पहले सिक्योरिटी मनी, नकली वेरिफिकेशन फीस, UPI पिन ठगी और अवास्तविक मजदूरी लालच।',
      kn: 'ವಂಚನೆಯ ಲಕ್ಷಣಗಳನ್ನು ಗುರುತಿಸಿ: ಮುಂಗಡ ಹಣ, ನಕಲಿ ಶುಲ್ಕ, UPI ಪಿನ್ ಮೋಸ ಮತ್ತು ಅಸಹಜ ವೇತನದ ಆಮಿಷ.',
    },
    steps: {
      en: [
        'Rule #1: Never pay money to get a job or uniform kit.',
        'Rule #2: Never approve a "UPI Collect Request" expecting to receive cash.',
        'Rule #3: Report suspicious listings under Safety & SOS to receive a trackable complaint ID.',
      ],
      hi: [
        'नियम 1: नौकरी या किट के नाम पर कभी पहले पैसे न दें।',
        'नियम 2: पैसे पाने के लिए कभी "Pay / Collect" अनुरोध पर UPI पिन न डालें।',
        'नियम 3: संदिग्ध पोस्ट की शिकायत Safety & SOS में दर्ज कर यूनिक ट्रैकिंग नंबर लें।',
      ],
      kn: [
        'ನಿಯಮ 1: ಕೆಲಸಕ್ಕಾಗಿ ಎಂದಿಗೂ ಮುಂಗಡ ಹಣ ನೀಡಬೇಡಿ.',
        'ನಿಯಮ 2: ಹಣ ಪಡೆಯಲು UPI ಪಿನ್ ನಮೂದಿಸುವುದಿಲ್ಲ—ವಂಚಕರಿಂದ ಎಚ್ಚರವಿರಿ.',
        'ನಿಯಮ 3: ಅನುಮಾನಾಸ್ಪದ ಜಾಹೀರಾತುಗಳನ್ನು Safety & SOS ನಲ್ಲಿ ವರದಿ ಮಾಡಿ.',
      ],
    },
    example: {
      en: 'Example: "Pay ₹750 for gate pass & helmet before joining tomorrow" is 100% a scam pattern caught by our Trust Engine.',
      hi: 'उदाहरण: "कल काम पर आने से पहले गेट पास और हेलमेट के ₹750 भेजें" — यह एक पक्का ठगी पैटर्न है।',
      kn: 'ಉದಾಹರಣೆ: "ನಾಳೆ ಕೆಲಸಕ್ಕೆ ಸೇರಲು ₹750 ಗೇಟ್ ಪಾಸ್ ಶುಲ್ಕ ಕಟ್ಟಿ" ಎಂಬುದು ಸ್ಪಷ್ಟ ವಂಚನೆ.',
    },
    quiz: [
      {
        question: {
          en: 'A caller says they sent ₹5,000 by mistake and sends a QR/Collect request for you to enter your PIN. What do you do?',
          hi: 'कोई कॉलर कहता है कि गलती से ₹5,000 भेजे हैं और वापस करने के लिए QR पर पिन डालने को कहे तो क्या करें?',
          kn: 'ತಪ್ಪಾಗಿ ಹಣ ಕಳುಹಿಸಿದ್ದೇನೆ, ವಾಪಸ್ ಕಳಿಸಲು ಪಿನ್ ಹಾಕಿ ಎಂದು ಕರೆ ಬಂದರೆ ಏನು ಮಾಡಬೇಕು?',
        },
        options: {
          en: ['Decline immediately — do not scan or enter PIN', 'Enter PIN right away'],
          hi: ['तुरंत मना करें — न स्कैन करें, न पिन डालें', 'तुरंत पिन डाल दें'],
          kn: ['ತಕ್ಷಣ ನಿರಾಕರಿಸಿ — ಪಿನ್ ನಮೂದಿಸಬೇಡಿ', 'ತಕ್ಷಣ ಪಿನ್ ಹಾಕಿ'],
        },
        correctIndex: 0,
        explanation: {
          en: 'You only enter a UPI PIN when money LEAVES your bank account. Hang up and block fraud callers.',
          hi: 'UPI पिन डालने से हमेशा पैसा आपके खाते से कटता है। ऐसी कॉल तुरंत काट दें।',
          kn: 'UPI ಪಿನ್ ಹಾಕಿದಾಗ ಹಣ ನಿಮ್ಮ ಖಾತೆಯಿಂದ ಕಡಿತಗೊಳ್ಳುತ್ತದೆ. ಅಂತಹ ಕರೆಗಳನ್ನು ತಕ್ಷಣ ಕತ್ತರಿಸಿ.',
        },
      },
    ],
  },
  {
    id: 'digital_literacy',
    order: 13,
    visualType: 'skill',
    navigateTab: 'learn',
    title: {
      en: '13. Digital Literacy',
      hi: '13. डिजिटल साक्षरता व स्मार्टफोन सुरक्षा',
      kn: '13. ಡಿಜಿಟಲ್ ಸಾಕ್ಷರತೆ ಮತ್ತು ಫೋನ್ ಸುರಕ್ಷತೆ',
    },
    summary: {
      en: 'Master voice search, multilingual keyboards, screen locks, SMS bank alerts, and safe document storage on Android smartphones.',
      hi: 'वॉइस सर्च, हिंदी/कन्नड़ कीबोर्ड, स्क्रीन लॉक, बैंक SMS अलर्ट और सुरक्षित दस्तावेज़ संभालना सीखें।',
      kn: 'ಧ್ವನಿ ಹುಡುಕಾಟ, ಕನ್ನಡ/ಹಿಂದಿ ಕೀಬೋರ್ಡ್, ಸ್ಕ್ರೀನ್ ಲಾಕ್ ಮತ್ತು ಬ್ಯಾಂಕ್ SMS ಎಚ್ಚರಿಕೆಗಳನ್ನು ಬಳಸುವುದನ್ನು ಕಲಿಯಿರಿ.',
    },
    steps: {
      en: [
        'Use a strong PIN or fingerprint lock on your smartphone—keep UPI apps locked.',
        'Enable voice typing (microphone icon) when writing long descriptions in Hindi or Kannada.',
        'Never install remote screen-sharing apps (AnyDesk/TeamViewer) when asked by strangers.',
      ],
      hi: [
        'फोन और UPI ऐप पर मजबूत पिन या फिंगरप्रिंट लॉक रखें।',
        'हिंदी या कन्नड़ में टाइप करने में दिक्कत हो तो कीबोर्ड के माइक आइकन का उपयोग करें।',
        'किसी अनजान के कहने पर स्क्रीन-शेयरिंग ऐप कभी इंस्टॉल न करें।',
      ],
      kn: [
        'ನಿಮ್ಮ ಫೋನ್ ಮತ್ತು UPI ಆ್ಯಪ್‌ಗಳಿಗೆ ಬಲವಾದ ಪಿನ್ ಅಥವಾ ಫಿಂಗರ್‌ಪ್ರಿಂಟ್ ಲಾಕ್ ಹಾಕಿ.',
        'ಟೈಪ್ ಮಾಡಲು ಕಷ್ಟವಾದರೆ ಧ್ವನಿ ಟೈಪಿಂಗ್ (ಮೈಕ್) ಬಳಸಿ.',
        'ಅಪರಿಚಿತರು ಹೇಳುವ ಸ್ಕ್ರೀನ್ ಶೇರಿಂಗ್ ಆ್ಯಪ್‌ಗಳನ್ನು ಇನ್‌ಸ್ಟಾಲ್ ಮಾಡಬೇಡಿ.',
      ],
    },
    example: {
      en: 'Example: Using KaamSaathi Dost voice mic lets you inspect wages and nearby jobs hands-free on site.',
      hi: 'उदाहरण: कामसाथी दोस्त वॉइस माइक से आप साइट पर काम करते हुए भी बोलकर जानकारी ले सकते हैं।',
      kn: 'ಉದಾಹರಣೆ: ಕಾಮ್‌ಸಾಥಿ ದೋಸ್ತ್ ಮೈಕ್ ಬಳಸಿ ಸೈಟ್‌ನಲ್ಲಿದ್ದಾಗಲೂ ಧ್ವನಿಯ ಮೂಲಕ ಮಾಹಿತಿ ಪಡೆಯಬಹುದು.',
    },
    quiz: [
      {
        question: {
          en: 'Why should you never install screen-sharing apps for unknown customer care callers?',
          hi: 'अनजान कॉलर के कहने पर स्क्रीन-शेयरिंग ऐप क्यों नहीं डालना चाहिए?',
          kn: 'ಅಪರಿಚಿತರು ಹೇಳುವ ಸ್ಕ್ರೀನ್ ಶೇರಿಂಗ್ ಆ್ಯಪ್ ಏಕೆ ಹಾಕಿಕೊಳ್ಳಬಾರದು?',
        },
        options: {
          en: ['They can see your OTPs, passwords, and steal money', 'It speeds up mobile internet'],
          hi: ['वे आपका OTP, पासवर्ड देखकर पैसे चुरा सकते हैं', 'इससे इंटरनेट तेज़ चलता है'],
          kn: ['ಅವರು ನಿಮ್ಮ OTP ಮತ್ತು ಪಾಸ್‌ವರ್ಡ್ ನೋಡಿ ಹಣ ಕದಿಯಬಹುದು', 'ಇಂಟರ್ನೆಟ್ ವೇಗ ಹೆಚ್ಚಾಗುತ್ತದೆ'],
        },
        correctIndex: 0,
        explanation: {
          en: 'Screen-sharing exposes every SMS OTP and banking screen on your phone in real time.',
          hi: 'स्क्रीन शेयर करने से आपके फोन का हर OTP और बैंकिंग स्क्रीन सामने वाले को दिख जाती है।',
          kn: 'ಸ್ಕ್ರೀನ್ ಶೇರಿಂಗ್‌ನಿಂದ ನಿಮ್ಮ ಎಲ್ಲಾ SMS OTP ಮತ್ತು ಬ್ಯಾಂಕ್ ವಿವರಗಳು ಅವರಿಗೆ ಕಾಣಿಸುತ್ತವೆ.',
        },
      },
    ],
  },
  {
    id: 'workplace_safety',
    order: 14,
    visualType: 'safety',
    navigateTab: 'learn',
    title: {
      en: '14. Workplace Safety',
      hi: '14. कार्यस्थल सुरक्षा (PPE व नियम)',
      kn: '14. ಕೆಲಸದ ಸ್ಥಳದ ಸುರಕ್ಷತೆ (PPE ನಿಯಮಗಳು)',
    },
    summary: {
      en: 'Essential helmet, harness, Lockout-Tagout electrical isolation, trench shoring, and 14434/108/112 emergency drills.',
      hi: 'हेलमेट, सेफ्टी हार्नेस, बिजली के काम में लॉकआउट-टैगआउट, और 14434 / 108 / 112 आपातकालीन नंबरों की पूरी समझ।',
      kn: 'ಹೆಲ್ಮೆಟ್, ಸೇಫ್ಟಿ ಬೆಲ್ಟ್, ವಿದ್ಯುತ್ ಲಾಕ್‌ಔಟ್-ಟ್ಯಾಗ್‌ಔಟ್ ಮತ್ತು 14434 / 108 / 112 ತುರ್ತು ಸೇವೆಗಳ ಮಾಹಿತಿ.',
    },
    steps: {
      en: [
        'Inspect ladders, scaffolding planks, and power tool insulation before every shift.',
        'Never work above 6 feet without a full-body safety harness anchored firmly.',
        'Switch OFF main MCB + Lockout-Tagout + test with non-contact tester before touching wires.',
      ],
      hi: [
        'हर शिफ्ट से पहले सीढ़ी, मचान (स्कैफोल्डिंग) और मशीनों के तार जांचें।',
        '6 फीट से ऊपर बिना सेफ्टी बेल्ट (हार्नेस) के काम न करें।',
        'बिजली के तार छूने से पहले मुख्य स्विच बंद कर टेस्टर से जांच ज़रूर करें।',
      ],
      kn: [
        'ಪ್ರತಿ ದಿನ ಕೆಲಸದ ಮೊದಲು ಏಣಿ, ಸ್ಕ್ಯಾಫೋಲ್ಡಿಂಗ್ ಮತ್ತು ಯಂತ್ರದ ವೈರ್ ಪರೀಕ್ಷಿಸಿ.',
        '6 ಅಡಿಗಿಂತ ಎತ್ತರದಲ್ಲಿ ಸೇಫ್ಟಿ ಬೆಲ್ಟ್ ಇಲ್ಲದೆ ಕೆಲಸ ಮಾಡಬೇಡಿ.',
        'ವಿದ್ಯುತ್ ವೈರ್ ಮುಟ್ಟುವ ಮೊದಲು ಮುಖ್ಯ ಸ್ವಿಚ್ ಆಫ್ ಮಾಡಿ ಟೆಸ್ಟರ್‌ನಿಂದ ಪರೀಕ್ಷಿಸಿ.',
      ],
    },
    example: {
      en: 'Example: Taking 2 minutes to verify MCB lockout saves lives from accidental switch-on by another worker.',
      hi: 'उदाहरण: MCB बंद कर लॉक व टैग लगाने में 2 मिनट लगते हैं, पर यह किसी दूसरे की गलती से होने वाले करंट से जान बचाता है।',
      kn: 'ಉದಾಹರಣೆ: MCB ಲಾಕ್‌ಔಟ್ ಮಾಡಲು 2 ನಿಮಿಷ ಸಾಕು, ಆದರೆ ಇದು ಜೀವ ಉಳಿಸುತ್ತದೆ.',
    },
    quiz: [
      {
        question: {
          en: 'Before working on high scaffolding above 6 feet, what PPE is mandatory?',
          hi: '6 फीट से ऊंची मचान पर काम करने से पहले क्या सुरक्षा उपकरण अनिवार्य है?',
          kn: '6 ಅಡಿಗಿಂತ ಎತ್ತರದಲ್ಲಿ ಕೆಲಸ ಮಾಡುವಾಗ ಯಾವ ಸುರಕ್ಷತಾ ಸಾಧನ ಕಡ್ಡಾಯ?',
        },
        options: {
          en: ['Anchored full-body safety harness + hard hat helmet', 'Normal slippers only'],
          hi: ['मजबूती से बंधा फुल-बॉडी सेफ्टी हार्नेस और हेलमेट', 'केवल साधारण चप्पल'],
          kn: ['ಸಂಪೂರ್ಣ ದೇಹದ ಸೇಫ್ಟಿ ಬೆಲ್ಟ್ ಮತ್ತು ಹೆಲ್ಮೆಟ್', 'ಕೇವಲ ಚಪ್ಪಲಿ ಸಾಕು'],
        },
        correctIndex: 0,
        explanation: {
          en: 'Fall arrest harnesses and helmets prevent fatal head injuries on construction sites.',
          hi: 'सेफ्टी बेल्ट और हेलमेट निर्माण स्थलों पर गंभीर दुर्घटनाओं को रोकते हैं।',
          kn: 'ಸೇಫ್ಟಿ ಬೆಲ್ಟ್ ಮತ್ತು ಹೆಲ್ಮೆಟ್ ನಿರ್ಮಾಣ ಸ್ಥಳಗಳಲ್ಲಿ ಪ್ರಾಣಾಪಾಯವನ್ನು ತಪ್ಪಿಸುತ್ತವೆ.',
        },
      },
    ],
  },
  {
    id: 'skill_development',
    order: 15,
    visualType: 'skill',
    navigateTab: 'learn',
    title: {
      en: '15. Skill Development',
      hi: '15. कौशल विकास व प्रमाणपत्र (PMKVY/RPL)',
      kn: '15. ಕೌಶಲ್ಯ ಅಭಿವೃದ್ಧಿ ಮತ್ತು ಪ್ರಮಾಣಪತ್ರ (RPL)',
    },
    summary: {
      en: 'Use Skill India RPL (Recognition of Prior Learning) and KaamSaathi Learning Studio modules to earn formal NSQF certification and higher wages.',
      hi: 'स्किल इंडिया RPL और कामसाथी लर्निंग स्टूडियो मॉड्यूल से अपने अनुभव को सरकारी NSQF प्रमाणपत्र में बदलें और बेहतर मजदूरी पाएं।',
      kn: 'ಸ್ಕಿಲ್ ಇಂಡಿಯಾ RPL ಮತ್ತು ಕಾಮ್‌ಸಾಥಿ ಲರ್ನಿಂಗ್ ಸ್ಟುಡಿಯೋ ಮೂಲಕ ಅಧಿಕೃತ ಪ್ರಮಾಣಪತ್ರ ಪಡೆದು ಹೆಚ್ಚಿನ ವೇತನ ಪಡೆಯಿರಿ.',
    },
    steps: {
      en: [
        'Explore the 15 trade & safety tracks inside KaamSaathi Learning Studio.',
        'Complete interactive quizzes and save modules to build steady knowledge.',
        'Enroll in free PMKVY / RPL Skill India centers for hands-on testing & NSQF cards.',
      ],
      hi: [
        'कामसाथी लर्निंग स्टूडियो में 15 ट्रेड और सुरक्षा श्रेणियां देखें।',
        'हर पाठ के बाद क्विज़ हल करें और ज़रूरी वीडियो सेव करें।',
        'सरकारी NSQF प्रमाणपत्र के लिए मुफ्त PMKVY / RPL केंद्र पर प्रैक्टिकल टेस्ट दें।',
      ],
      kn: [
        'ಕಾಮ್‌ಸಾಥಿ ಲರ್ನಿಂಗ್ ಸ್ಟುಡಿಯೋದಲ್ಲಿ 15 ವೃತ್ತಿ ಮತ್ತು ಸುರಕ್ಷತಾ ವಿಭಾಗಗಳನ್ನು ನೋಡಿ.',
        'ಪ್ರತಿ ಪಾಠದ ನಂತರ ಕ್ವಿಜ್ ಪೂರ್ಣಗೊಳಿಸಿ.',
        'ಉಚಿತ PMKVY / RPL ಕೇಂದ್ರಗಳಲ್ಲಿ ಪರೀಕ್ಷೆ ನೀಡಿ NSQF ಪ್ರಮಾಣಪತ್ರ ಪಡೆಯಿರಿ.',
      ],
    },
    example: {
      en: 'Example: Upgrading from general helper to certified Solar Rooftop & Inverter Installer often lifts daily earnings by 25–40%.',
      hi: 'उदाहरण: सामान्य हेल्पर से प्रमाणित सोलर व इन्वर्टर तकनीशियन बनने पर दैनिक कमाई 25–40% तक बढ़ सकती है।',
      kn: 'ಉದಾಹರಣೆ: ಸಾಮಾನ್ಯ ಸಹಾಯಕರಿಂದ ಪ್ರಮಾಣೀಕೃತ ಸೋಲಾರ್ ತಂತ್ರಜ್ಞರಾದರೆ ದಿನಗೂಲಿ 25–40% ಹೆಚ್ಚಾಗಬಹುದು.',
    },
    quiz: [
      {
        question: {
          en: 'Who is PMKVY Recognition of Prior Learning (RPL) designed for?',
          hi: 'PMKVY RPL (पूर्व अनुभव मान्यता) किसके लिए बनाया गया है?',
          kn: 'PMKVY RPL ಪ್ರಮಾಣಪತ್ರ ಯಾರಿಗಾಗಿ ರೂಪಿಸಲಾಗಿದೆ?',
        },
        options: {
          en: ['Experienced workers who learned skills on site without formal certificates', 'Only university PhD graduates'],
          hi: ['अनुभवी कामगार जिन्होंने साइट पर काम सीखा पर प्रमाणपत्र नहीं है', 'केवल विश्वविद्यालय के छात्र'],
          kn: ['ಅನುಭವ ಹೊಂದಿದ್ದರೂ ಅಧಿಕೃತ ಪ್ರಮಾಣಪತ್ರ ಇಲ್ಲದ ಕಾರ್ಮಿಕರಿಗಾಗಿ', 'ಕೇವಲ ಪದವೀಧರರಿಗೆ ಮಾತ್ರ'],
        },
        correctIndex: 0,
        explanation: {
          en: 'RPL formally assesses your existing trade experience and issues an official Skill India certificate.',
          hi: 'RPL आपके वर्षों के वास्तविक अनुभव का परीक्षण कर आधिकारिक स्किल इंडिया प्रमाणपत्र देता है।',
          kn: 'RPL ನಿಮ್ಮ ಅನುಭವವನ್ನು ಪರೀಕ್ಷಿಸಿ ಅಧಿಕೃತ ಸ್ಕಿಲ್ ಇಂಡಿಯಾ ಪ್ರಮಾಣಪತ್ರ ನೀಡುತ್ತದೆ.',
        },
      },
    ],
  },
  {
    id: 'career_improvement',
    order: 16,
    visualType: 'skill',
    navigateTab: 'dashboard',
    title: {
      en: '16. Career Improvement',
      hi: '16. करियर उन्नति व ठेकेदार बनना',
      kn: '16. ವೃತ್ತಿ ಪ್ರಗತಿ ಮತ್ತು ಗುತ್ತಿಗೆದಾರರಾಗುವುದು',
    },
    summary: {
      en: 'Build a verified reputation with confirmed Work Diaries, learn team estimation, GST/billing basics, and grow into a supervisor or micro-contractor.',
      hi: 'सत्यापित कार्य डायरी से भरोसेमंद रिकॉर्ड बनाएं, टीम प्रबंधन व लागत अनुमान सीखें, और सुपरवाइजर या छोटे ठेकेदार बनें।',
      kn: 'ದೃಢೀಕೃತ ಡೈರಿ ದಾಖಲೆಗಳಿಂದ ನಂಬಿಕೆ ಬೆಳೆಸಿ, ತಂಡ ನಿರ್ವಹಣೆ ಕಲಿತು ಸೂಪರ್‌ವೈಸರ್ ಅಥವಾ ಕಿರು ಗುತ್ತಿಗೆದಾರರಾಗಿ ಬೆಳೆಯಿರಿ.',
    },
    steps: {
      en: [
        'Collect Employer Confirmed entries consistently—this proves reliability over months.',
        'Master blueprint reading, material estimation, and clear client communication.',
        'Transition cleanly using Mudra / Vishwakarma toolkits to manage small 3–5 worker crews.',
      ],
      hi: [
        'नियमित रूप से "Employer Confirmed" हाजिरी प्राप्त करें—यह आपका पक्का कार्य रिकॉर्ड बनता है।',
        'सामग्री लागत अनुमान, माप और ग्राहक संवाद में दक्ष बनें।',
        'मुद्रा / विश्वकर्मा सहायता से 3–5 कामगारों की अपनी टीम या छोटा व्यवसाय शुरू करें।',
      ],
      kn: [
        'ನಿಯಮಿತವಾಗಿ "Employer Confirmed" ಹಾಜರಾತಿ ಪಡೆಯಿರಿ—ಇದು ನಿಮ್ಮ ವಿಶ್ವಾಸಾರ್ಹತೆಯನ್ನು ತೋರಿಸುತ್ತದೆ.',
        'ಸಾಮಗ್ರಿ ಅಂದಾಜು ಮತ್ತು ಗ್ರಾಹಕರೊಂದಿಗೆ ಸ್ಪಷ್ಟ ಸಂವಹನ ಕಲಿಯಿರಿ.',
        'ಮುದ್ರಾ / ವಿಶ್ವಕರ್ಮ ಯೋಜನೆಗಳ ನೆರವಿನಿಂದ 3–5 ಜನರ ತಂಡವನ್ನು ಮುನ್ನಡೆಸಿ.',
      ],
    },
    example: {
      en: 'Example: Keeping zero-dispute Work Diaries for 12 months gives strong proof when applying for a PM Mudra toolkit loan.',
      hi: 'उदाहरण: 12 महीने का साफ कार्य डायरी रिकॉर्ड बैंक से टूलकिट या मुद्रा लोन लेने में भी मजबूत आधार बनता है।',
      kn: 'ಉದಾಹರಣೆ: 12 ತಿಂಗಳ ಸ್ಪಷ್ಟ ವರ್ಕ್ ಡೈರಿ ದಾಖಲೆಯು ಬ್ಯಾಂಕ್ ಅಥವಾ ಮುದ್ರಾ ಸಾಲ ಪಡೆಯಲು ನೆರವಾಗುತ್ತದೆ.',
    },
    quiz: [
      {
        question: {
          en: 'What helps a skilled worker transition reliably to team supervisor or contractor?',
          hi: 'कुशल कामगार से टीम सुपरवाइजर या ठेकेदार बनने में क्या मदद करता है?',
          kn: 'ಕುಶಲ ಕಾರ್ಮಿಕರು ಸೂಪರ್‌ವೈಸರ್ ಅಥವಾ ಗುತ್ತಿಗೆದಾರರಾಗಲು ಏನು ಸಹಾಯ ಮಾಡುತ್ತದೆ?',
        },
        options: {
          en: ['Confirmed work track record, transparent wage records, and estimation skills', 'Skipping safety gear to rush work'],
          hi: ['सत्यापित कार्य इतिहास, पारदर्शी हिसाब और लागत अनुमान कौशल', 'सुरक्षा नियम तोड़कर जल्दी काम खत्म करना'],
          kn: ['ದೃಢೀಕೃತ ಕೆಲಸದ ದಾಖಲೆ, ಪಾರದರ್ಶಕ ಲೆಕ್ಕ ಮತ್ತು ಅಂದಾಜು ಕೌಶಲ್ಯ', 'ಸುರಕ್ಷತಾ ನಿಯಮಗಳನ್ನು ಬಿಡುವುದು'],
        },
        correctIndex: 0,
        explanation: {
          en: 'Clients and general contractors hire supervisors who keep clean attendance logs, safe sites, and transparent accounts.',
          hi: 'ग्राहक और बड़े बिल्डर उन सुपरवाइजरों पर भरोसा करते हैं जिनका सुरक्षा और हिसाब-किताब साफ होता है।',
          kn: 'ಸ್ವಚ್ಛ ಲೆಕ್ಕ ಮತ್ತು ಸುರಕ್ಷಿತ ಕೆಲಸದ ದಾಖಲೆ ಇರುವವರನ್ನು ಗ್ರಾಹಕರು ಹೆಚ್ಚಾಗಿ ನಂಬುತ್ತಾರೆ.',
        },
      },
    ],
  },
];

interface KaamSaathiAiGuideProps {
  onNavigateToTab: (tab: string) => void;
  onOpenVoiceAssistant?: () => void;
}

export const KaamSaathiAiGuide: React.FC<KaamSaathiAiGuideProps> = ({
  onNavigateToTab,
  onOpenVoiceAssistant,
}) => {
  const { language, setLanguage } = useLanguage();
  const { user } = useAuth();
  const storageKey = `kaamsaathi_guide_progress_${user?.id || 'guest'}`;

  const [selectedId, setSelectedId] = useState<string>(GUIDE_TOPICS[0].id);
  const [completedIds, setCompletedIds] = useState<string[]>([]);
  const [quizAnswers, setQuizAnswers] = useState<Record<string, number>>({});
  const [isSpeaking, setIsSpeaking] = useState(false);

  // Live Gemini Q&A teacher state
  const [question, setQuestion] = useState('');
  const [aiReply, setAiReply] = useState<{ available: boolean; answer: string } | null>(null);
  const [askingAi, setAskingAi] = useState(false);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(storageKey);
      if (saved) setCompletedIds(JSON.parse(saved));
    } catch {
      // ignore storage failure
    }
  }, [storageKey]);

  useEffect(() => {
    return () => {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  const topic = GUIDE_TOPICS.find((t) => t.id === selectedId) || GUIDE_TOPICS[0];

  const speakLesson = (textOverride?: string) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const spoken =
      textOverride ||
      `${topic.title[language]}. ${topic.summary[language]} ${topic.steps[language].join('. ')} ${topic.example[language]}`;
    const utterance = new SpeechSynthesisUtterance(spoken);
    utterance.lang = language === 'hi' ? 'hi-IN' : language === 'kn' ? 'kn-IN' : 'en-IN';
    utterance.rate = 0.94;
    utterance.onstart = () => setIsSpeaking(true);
    utterance.onend = () => setIsSpeaking(false);
    utterance.onerror = () => setIsSpeaking(false);
    window.speechSynthesis.speak(utterance);
  };

  const stopSpeaking = () => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
      setIsSpeaking(false);
    }
  };

  const toggleCompleted = (id: string) => {
    const next = completedIds.includes(id)
      ? completedIds.filter((x) => x !== id)
      : [...completedIds, id];
    setCompletedIds(next);
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
    } catch {
      // ignore
    }
  };

  const handleSelectQuizOption = (quizIdx: number, optIdx: number) => {
    const key = `${topic.id}_${quizIdx}`;
    setQuizAnswers((prev) => ({ ...prev, [key]: optIdx }));
    if (optIdx === topic.quiz[quizIdx].correctIndex && !completedIds.includes(topic.id)) {
      toggleCompleted(topic.id);
    }
  };

  const handleAskTeacher = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!question.trim()) return;
    setAskingAi(true);
    try {
      const res = await askAiGuide({
        topic: topic.title.en,
        question: question.trim(),
        language,
      });
      const replyText =
        res.answer ||
        res.error ||
        (language === 'hi'
          ? 'लाइव AI शिक्षक अभी उपलब्ध नहीं है। ऊपर दिए गए चरणों और उदाहरण का उपयोग करें।'
          : language === 'kn'
          ? 'ಲೈವ್ AI ಶಿಕ್ಷಕರು ಸದ್ಯಕ್ಕೆ ಲಭ್ಯವಿಲ್ಲ. ಮೇಲಿನ ಹಂತಗಳು ಮತ್ತು ಉದಾಹರಣೆಯನ್ನು ಅನುಸರಿಸಿ.'
          : 'Live AI Teacher key is not configured on this server. Please follow the verified written lesson steps above.');
      setAiReply({ available: res.available, answer: replyText });
    } finally {
      setAskingAi(false);
    }
  };

  const renderIllustration = () => {
    if (topic.visualType === 'radar') return <TradeRadarIllustration className="w-16 h-16 shrink-0" />;
    if (topic.visualType === 'diary') return <WorkDiaryLedgerIllustration className="w-16 h-16 shrink-0" />;
    if (topic.visualType === 'skill') return <SkillGrowthIllustration className="w-16 h-16 shrink-0" />;
    return <SafetyShieldIllustration className="w-16 h-16 shrink-0" />;
  };

  const progressPct = Math.round((completedIds.length / GUIDE_TOPICS.length) * 100);

  return (
    <div className="space-y-6">
      {/* Top Personal Digital Teacher Banner */}
      <div className="bg-white rounded-2xl border border-[#E7EBE5] p-5 sm:p-6 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-5">
        <div className="flex items-start sm:items-center gap-4">
          <div className="w-16 h-16 rounded-2xl overflow-hidden border border-[#E7EBE5] shrink-0 bg-[#124C3B]">
            <SafeImage
              src={MEDIA_ASSETS.aiGuideMentorPortrait}
              alt="KaamSaathi AI Digital Teacher"
              className="w-full h-full object-cover"
              loading="eager"
            />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[#0D9488]">
                Personal Digital Teacher · 16 Modules
              </span>
              <span className="text-[11px] font-mono text-[#52605B]">
                {completedIds.length}/{GUIDE_TOPICS.length} completed ({progressPct}%)
              </span>
            </div>
            <h1 className="text-2xl font-extrabold text-[#124C3B] font-display tracking-tight mt-0.5">
              KaamSaathi AI Guide
            </h1>
            <p className="text-xs sm:text-sm text-[#52605B] mt-0.5 max-w-2xl">
              Step-by-step interactive guidance in English, Hindi, and Kannada—with voice playback, workplace examples, and short confidence quizzes.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Quick Language Sync */}
          <div className="flex items-center bg-[#F8F8F2] border border-[#E7EBE5] rounded-xl p-1 text-xs font-semibold">
            {(['en', 'hi', 'kn'] as LanguageCode[]).map((lang) => (
              <button
                key={lang}
                type="button"
                onClick={() => setLanguage(lang)}
                className={`px-3 py-1.5 rounded-lg cursor-pointer transition-colors ${
                  language === lang
                    ? 'bg-[#124C3B] text-[#F8F8F2]'
                    : 'text-[#52605B] hover:text-[#124C3B]'
                }`}
              >
                {lang === 'en' ? 'English' : lang === 'hi' ? 'हिन्दी' : 'ಕನ್ನಡ'}
              </button>
            ))}
          </div>

          {onOpenVoiceAssistant && (
            <button
              type="button"
              onClick={onOpenVoiceAssistant}
              className="px-4 py-2 rounded-xl bg-[#F2B544] hover:bg-[#e5a836] text-[#124C3B] text-xs font-bold cursor-pointer transition-colors"
            >
              Ask Dost by Voice
            </button>
          )}
        </div>
      </div>

      {/* Main Two-Column Curriculum + Interactive Lesson Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Topic Index (16 Topics) */}
        <aside className="lg:col-span-4 bg-white rounded-2xl border border-[#E7EBE5] p-3.5 shadow-xs space-y-2 lg:sticky lg:top-20">
          <div className="px-2 py-1.5 flex items-center justify-between border-b border-[#E7EBE5]">
            <span className="text-xs font-bold text-[#124C3B] uppercase tracking-wider">
              Curriculum Modules
            </span>
            <span className="text-[11px] font-mono text-[#0D9488] font-semibold">
              {completedIds.length}/{GUIDE_TOPICS.length}
            </span>
          </div>

          {/* Progress Bar */}
          <div className="px-2 pt-1 pb-2">
            <div className="h-2 w-full bg-[#F8F8F2] rounded-full overflow-hidden border border-[#E7EBE5]">
              <div
                className="h-full bg-[#0D9488] transition-all duration-300"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>

          <div className="max-h-[540px] overflow-y-auto space-y-1 pr-1">
            {GUIDE_TOPICS.map((item) => {
              const active = item.id === topic.id;
              const done = completedIds.includes(item.id);
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    stopSpeaking();
                    setSelectedId(item.id);
                    setAiReply(null);
                  }}
                  className={`w-full text-left px-3 py-2.5 rounded-xl text-xs font-semibold flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#124C3B] text-[#F8F8F2]'
                      : 'text-[#202B28] hover:bg-[#F8F8F2]'
                  }`}
                >
                  <span className="truncate">{item.title[language]}</span>
                  {done ? (
                    <CheckCircle2
                      className={`w-4 h-4 shrink-0 ${active ? 'text-[#F2B544]' : 'text-[#0D9488]'}`}
                    />
                  ) : (
                    <ChevronRight className={`w-3.5 h-3.5 shrink-0 ${active ? 'text-white/70' : 'text-[#52605B]'}`} />
                  )}
                </button>
              );
            })}
          </div>
        </aside>

        {/* Right Interactive Lesson Canvas */}
        <div className="lg:col-span-8 space-y-5">
          <div className="bg-white rounded-2xl border border-[#E7EBE5] p-5 sm:p-6 shadow-xs space-y-5">
            {/* Lesson Header + Audio Controls */}
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-4 border-b border-[#E7EBE5]">
              <div className="flex items-start gap-4">
                {renderIllustration()}
                <div>
                  <span className="text-[11px] font-mono uppercase font-semibold text-[#0D9488]">
                    Module {topic.order} of 16
                  </span>
                  <h2 className="text-xl sm:text-2xl font-extrabold text-[#124C3B] font-display tracking-tight mt-0.5">
                    {topic.title[language]}
                  </h2>
                  <p className="text-sm text-[#52605B] mt-1 leading-relaxed">
                    {topic.summary[language]}
                  </p>
                </div>
              </div>
            </div>

            {/* Voice Action Row */}
            <div className="flex flex-wrap items-center gap-2.5">
              {!isSpeaking ? (
                <button
                  type="button"
                  onClick={() => speakLesson()}
                  className="px-4 py-2 rounded-xl bg-[#124C3B] hover:bg-[#0e3c2f] text-white text-xs font-semibold flex items-center gap-2 cursor-pointer transition-colors"
                >
                  <Volume2 className="w-4 h-4 text-[#F2B544]" />
                  <span>
                    {language === 'hi'
                      ? 'आवाज़ में सुनें'
                      : language === 'kn'
                      ? 'ಧ್ವನಿಯಲ್ಲಿ ಕೇಳಿ'
                      : 'Listen to Lesson'}
                  </span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={stopSpeaking}
                  className="px-4 py-2 rounded-xl bg-rose-700 hover:bg-rose-800 text-white text-xs font-semibold flex items-center gap-2 cursor-pointer transition-colors"
                >
                  <VolumeX className="w-4 h-4" />
                  <span>Stop Audio</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => speakLesson()}
                className="px-3.5 py-2 rounded-xl border border-[#E7EBE5] bg-[#F8F8F2] hover:bg-white text-[#124C3B] text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>
                  {language === 'hi' ? 'फिर से सुनें' : language === 'kn' ? 'ಮತ್ತೆ ಕೇಳಿ' : 'Repeat Explanation'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => onNavigateToTab(topic.navigateTab)}
                className="px-3.5 py-2 rounded-xl border border-[#0D9488]/30 bg-[#0D9488]/10 hover:bg-[#0D9488]/20 text-[#124C3B] text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                <span>Open Feature</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>

              <button
                type="button"
                onClick={() => toggleCompleted(topic.id)}
                className={`ml-auto px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors ${
                  completedIds.includes(topic.id)
                    ? 'bg-[#0D9488] text-white'
                    : 'border border-[#E7EBE5] text-[#52605B] hover:text-[#124C3B]'
                }`}
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>{completedIds.includes(topic.id) ? 'Completed' : 'Mark Complete'}</span>
              </button>
            </div>

            {/* Step-by-Step Practical Instructions */}
            <div className="space-y-2.5">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#124C3B]">
                {language === 'hi'
                  ? 'आसान कदम-दर-कदम तरीका'
                  : language === 'kn'
                  ? 'ಸುಲಭ ಹಂತ-ಹಂತದ ಮಾರ್ಗದರ್ಶಿ'
                  : 'Step-by-Step Guide'}
              </h3>
              <ol className="space-y-2">
                {topic.steps[language].map((step, i) => (
                  <li
                    key={i}
                    className="flex items-start gap-3 p-3 rounded-xl bg-[#F8F8F2] border border-[#E7EBE5] text-sm text-[#202B28]"
                  >
                    <span className="w-6 h-6 rounded-lg bg-[#124C3B] text-[#F2B544] font-mono text-xs font-bold flex items-center justify-center shrink-0">
                      {i + 1}
                    </span>
                    <span className="leading-relaxed">{step}</span>
                  </li>
                ))}
              </ol>
            </div>

            {/* Real-World Worksite Example */}
            <div className="p-4 rounded-xl bg-[#FEF6E6] border border-[#F2B544]/40 text-xs sm:text-sm text-[#202B28] leading-relaxed">
              <strong className="text-[#124C3B] block mb-1">
                {language === 'hi'
                  ? 'वास्तविक कार्य उदाहरण'
                  : language === 'kn'
                  ? 'ನೈಜ ಕೆಲಸದ ಉದಾಹರಣೆ'
                  : 'Practical Worksite Example'}
              </strong>
              {topic.example[language]}
            </div>

            {/* Quick Check Quiz */}
            <div className="pt-3 border-t border-[#E7EBE5] space-y-3">
              <div className="flex items-center gap-2">
                <Award className="w-4 h-4 text-[#0D9488]" />
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#124C3B]">
                  {language === 'hi'
                    ? 'समझ जांचें (छोटी प्रश्नोत्तरी)'
                    : language === 'kn'
                    ? 'ತ್ವರಿತ ಕಲಿಕಾ ಕ್ವಿಜ್'
                    : 'Quick Knowledge Check'}
                </h3>
              </div>

              {topic.quiz.map((q, qIdx) => {
                const chosen = quizAnswers[`${topic.id}_${qIdx}`];
                const isRight = chosen === q.correctIndex;
                return (
                  <div key={qIdx} className="p-4 rounded-xl border border-[#E7EBE5] bg-white space-y-2.5">
                    <p className="text-sm font-bold text-[#202B28]">{q.question[language]}</p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {q.options[language].map((opt, optIdx) => {
                        const selected = chosen === optIdx;
                        return (
                          <button
                            key={optIdx}
                            type="button"
                            onClick={() => handleSelectQuizOption(qIdx, optIdx)}
                            className={`text-left px-3.5 py-2.5 rounded-xl border text-xs font-semibold transition-colors cursor-pointer ${
                              selected
                                ? optIdx === q.correctIndex
                                  ? 'bg-[#0D9488] text-white border-[#0D9488]'
                                  : 'bg-rose-50 text-rose-900 border-rose-300'
                                : 'bg-[#F8F8F2] text-[#202B28] border-[#E7EBE5] hover:border-[#124C3B]'
                            }`}
                          >
                            {opt}
                          </button>
                        );
                      })}
                    </div>
                    {chosen !== undefined && (
                      <p
                        className={`text-xs font-medium pt-1 ${
                          isRight ? 'text-[#0D9488]' : 'text-rose-700'
                        }`}
                      >
                        {isRight ? 'Correct: ' : 'Tip: '}
                        {q.explanation[language]}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Live AI Teacher Q&A Box */}
          <div className="bg-white rounded-2xl border border-[#E7EBE5] p-5 shadow-xs space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-[#0D9488]" />
                <h3 className="font-bold text-sm text-[#124C3B] font-display">
                  Ask KaamSaathi Digital Teacher About "{topic.title[language]}"
                </h3>
              </div>
              <span className="text-[11px] font-mono text-[#52605B]">EN · HI · KN</span>
            </div>

            <form onSubmit={handleAskTeacher} className="flex items-center gap-2">
              <input
                type="text"
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                placeholder={
                  language === 'hi'
                    ? 'इस विषय पर कोई भी सवाल पूछें...'
                    : language === 'kn'
                    ? 'ಈ ವಿಷಯದ ಬಗ್ಗೆ ಪ್ರಶ್ನೆ ಕೇಳಿ...'
                    : 'Ask any practical question about this topic...'
                }
                className="flex-1 px-3.5 py-2.5 rounded-xl border border-[#E7EBE5] bg-[#F8F8F2] focus:bg-white text-sm text-[#202B28] focus:outline-none focus:ring-2 focus:ring-[#0D9488]"
              />
              <button
                type="submit"
                disabled={askingAi || !question.trim()}
                className="px-4 py-2.5 rounded-xl bg-[#124C3B] hover:bg-[#0e3c2f] disabled:opacity-40 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer shrink-0"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{askingAi ? 'Thinking...' : 'Ask Teacher'}</span>
              </button>
            </form>

            {aiReply && (
              <div className="p-4 rounded-xl bg-[#F8F8F2] border border-[#E7EBE5] space-y-2 text-xs sm:text-sm text-[#202B28]">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-[#124C3B]">
                    {aiReply.available ? 'AI Teacher Explanation' : 'Offline Curriculum Note'}
                  </span>
                  <button
                    type="button"
                    onClick={() => speakLesson(aiReply.answer)}
                    className="text-xs font-semibold text-[#0D9488] hover:text-[#124C3B] flex items-center gap-1 cursor-pointer"
                  >
                    <Volume2 className="w-3.5 h-3.5" />
                    <span>Read Aloud</span>
                  </button>
                </div>
                <p className="whitespace-pre-wrap leading-relaxed">{aiReply.answer}</p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
