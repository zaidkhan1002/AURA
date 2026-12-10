import React, { createContext, useCallback, useContext, useState } from 'react';

export type IndianLangCode = 'en' | 'hi' | 'ta' | 'te' | 'bn' | 'mr' | 'gu' | 'kn' | 'ml';

export interface LanguageOption {
  code: IndianLangCode;
  nativeName: string;
  englishName: string;
  speechLocale: string;
}

export const INDIAN_LANGUAGES: LanguageOption[] = [
  { code: 'en', nativeName: 'English', englishName: 'English', speechLocale: 'en-IN' },
  { code: 'hi', nativeName: 'हिन्दी', englishName: 'Hindi', speechLocale: 'hi-IN' },
  { code: 'mr', nativeName: 'मराठी', englishName: 'Marathi', speechLocale: 'mr-IN' },
  { code: 'ta', nativeName: 'தமிழ்', englishName: 'Tamil', speechLocale: 'ta-IN' },
  { code: 'te', nativeName: 'తెలుగు', englishName: 'Telugu', speechLocale: 'te-IN' },
  { code: 'bn', nativeName: 'বাংলা', englishName: 'Bengali', speechLocale: 'bn-IN' },
  { code: 'gu', nativeName: 'ગુજરાતી', englishName: 'Gujarati', speechLocale: 'gu-IN' },
  { code: 'kn', nativeName: 'ಕನ್ನಡ', englishName: 'Kannada', speechLocale: 'kn-IN' },
  { code: 'ml', nativeName: 'മലയാളം', englishName: 'Malayalam', speechLocale: 'ml-IN' },
];

type TranslationDict = Record<string, string>;

const EN: TranslationDict = {
  appSubtitle: 'Emergency SOS & Urban Resilience',
  calmModeBtn: 'Calm & Assisted Help',
  emergencySosBtn: 'Emergency SOS',
  staffLoginBtn: 'Staff / Account Login',
  onlineLabel: 'Online (Tap to Test Offline)',
  offlineLabel: 'Offline Mode Active',
  noSignupBadge: 'NO SIGN-UP REQUIRED',
  needHelpTitle: 'Need Help Now? Send Emergency SOS',
  needHelpSubtitle:
    'Works even without an account. If your signal drops, your SOS saves safely on this device and sends automatically when signal returns.',
  stepWhatEmergency: '1. What is the emergency?',
  stepTellUs: '2. Tell us quickly (tap or speak)',
  stepLocation: '3. Your Location',
  detectGps: 'Detect My GPS',
  sendSosNow: 'SEND EMERGENCY SOS NOW',
  saveSosOffline: 'SAVE SOS OFFLINE ON DEVICE',
  smsRelay: 'Send via SMS Relay',
  call112: 'Call 112',
  trackYourSos: 'Track Your SOS Status',
  trackBtn: 'Track',
  safeShelters: 'Safe Shelters & Hospitals',
  helplinesTitle: '24x7 Verified Emergency Helplines',
  catFlood: 'Flood / Trapped',
  catMedical: 'Medical Emergency',
  catFire: 'Fire / Smoke',
  catAccident: 'Road Accident',
  catCivic: 'Road / Utility Issue',
  catLandslide: 'Landslide / Collapse',
  catPower: 'Power Outage / Wire Down',
  citizenPortalTitle: 'Citizen Emergency & Civic Portal',
  commandCentreTitle: 'AURA Command Centre',
  fieldPortalTitle: 'Field Responder Mobile Terminal',
  signOut: 'Sign Out',
  calmHeaderTitle: 'Take a Slow Breath. You Are Safe Here.',
  calmHeaderSubtitle:
    'If you feel overwhelmed, panicking, dizzy, or confused, follow this gentle rhythm. You do not need to type anything.',
  breatheIn: 'Breathe In Gently...',
  breatheHold: 'Hold Softly...',
  breatheOut: 'Breathe Out Slowly...',
  restPause: 'Rest & Relax...',
  startBreathing: 'Start Calming Breath',
  pauseBreathing: 'Pause',
  ambientAudioOn: 'Soft Calming Tone: ON',
  ambientAudioOff: 'Soft Calming Tone: OFF',
  readAloudBtn: 'Listen (Voice Guide)',
  stopVoiceBtn: 'Stop Voice',
  reassuranceText:
    'You are not alone. Breathe in for 4 seconds, hold gently for 4 seconds, and breathe out for 6 seconds. Help can be requested in one tap below without typing.',
  bigHelpNow: 'I Need Help Right Now',
  bigHurt: 'I Am Hurt / Need Doctor',
  bigWater: 'Water / Flood Around Me',
  bigLost: 'I Feel Confused / Lost',
  callMentalHelpline: 'Talk to Caring Counselor (Tele-MANAS 14416)',
  groundingTitle: '5-Step Mind Grounding (Stop Panic Fast)',
  g5: '5 Things you can SEE around you right now',
  g4: '4 Things you can TOUCH (your clothes, chair, wall)',
  g3: '3 Sounds you can HEAR (fan, birds, your breath)',
  g2: '2 Slow deep breaths — shoulders down',
  g1: '1 Safe person or tap "I Need Help Right Now" above',
  voiceSpeak: 'Speak Details',
  voiceListening: 'Listening...',
};

const TRANSLATIONS: Record<IndianLangCode, TranslationDict> = {
  en: EN,
  hi: {
    ...EN,
    appSubtitle: 'आपातकालीन SOS और शहरी सुरक्षा',
    calmModeBtn: 'मन शांत करें / सरल सहायता',
    emergencySosBtn: 'आपातकालीन SOS',
    staffLoginBtn: 'स्टाफ / खाता लॉगिन',
    onlineLabel: 'ऑनलाइन (ऑफ़लाइन टेस्ट करें)',
    offlineLabel: 'ऑफ़लाइन मोड सक्रिय',
    noSignupBadge: 'लॉगिन की आवश्यकता नहीं',
    needHelpTitle: 'तुरंत मदद चाहिए? आपातकालीन SOS भेजें',
    needHelpSubtitle:
      'बिना खाते के भी काम करता है। नेटवर्क जाने पर भी संदेश सुरक्षित रहता है और सिग्नल आते ही अपने-आप भेज दिया जाता है।',
    stepWhatEmergency: '1. किस प्रकार की आपात स्थिति है?',
    stepTellUs: '2. जल्दी बताएं (बटन दबाएं या बोलें)',
    stepLocation: '3. आपका स्थान (लोकेशन)',
    detectGps: 'मेरा GPS खोजें',
    sendSosNow: 'अभी आपातकालीन SOS भेजें',
    saveSosOffline: 'डिवाइस में ऑफ़लाइन सहेजें',
    smsRelay: 'SMS से भेजें',
    call112: '112 पर कॉल करें',
    trackYourSos: 'अपने SOS की स्थिति देखें',
    trackBtn: 'ट्रैक करें',
    safeShelters: 'नजदीकी सुरक्षित आश्रय और अस्पताल',
    helplinesTitle: '24x7 आपातकालीन हेल्पलाइन नंबर',
    catFlood: 'बाढ़ / पानी में फँसे',
    catMedical: 'मेडिकल आपातकाल',
    catFire: 'आग / धुआँ',
    catAccident: 'सड़क दुर्घटना',
    catCivic: 'सड़क / बिजली समस्या',
    catLandslide: 'भूस्खलन / मलबे का गिरना',
    catPower: 'बिजली गुल / तार टूटा',
    citizenPortalTitle: 'नागरिक आपातकालीन और सेवा पोर्टल',
    commandCentreTitle: 'AURA कमांड सेंटर',
    fieldPortalTitle: 'फील्ड रिस्पॉन्डर मोबाइल पोर्टल',
    signOut: 'लॉग आउट',
    calmHeaderTitle: 'धीरे-धीरे सांस लें। आप यहाँ सुरक्षित हैं।',
    calmHeaderSubtitle:
      'अगर आपको घबराहट, डर या उलझन महसूस हो रही है, तो इस शांत घेरे के साथ सांस लें। आपको कुछ टाइप करने की जरूरत नहीं है।',
    breatheIn: 'धीरे से सांस अंदर लें...',
    breatheHold: 'आराम से रोकें...',
    breatheOut: 'सांस को धीरे बाहर छोड़ें...',
    restPause: 'शांति से विश्राम करें...',
    startBreathing: 'शांत श्वास शुरू करें',
    pauseBreathing: 'रोकें',
    ambientAudioOn: 'सुखद शांत ध्वनि: चालू',
    ambientAudioOff: 'सुखद शांत ध्वनि: बंद',
    readAloudBtn: 'सुनें (आवाज़ सहायता)',
    stopVoiceBtn: 'आवाज़ रोकें',
    reassuranceText:
      'आप अकेले नहीं हैं। 4 सेकंड तक धीरे सांस अंदर लें, 4 सेकंड रोकें और 6 सेकंड में बाहर छोड़ें। नीचे एक बटन दबाकर बिना लिखे तुरंत मदद मंगाएं।',
    bigHelpNow: 'मुझे अभी तुरंत मदद चाहिए',
    bigHurt: 'चोट लगी है / डॉक्टर चाहिए',
    bigWater: 'मेरे आसपास बाढ़ / पानी है',
    bigLost: 'मैं घबराया हुआ / रास्ता भूल गया हूँ',
    callMentalHelpline: 'मनोचिकित्सा सहायता से बात करें (Tele-MANAS 14416)',
    groundingTitle: 'घबराहट रोकने के 5 आसान कदम',
    g5: '5 चीज़ें जो आप अभी अपने आसपास देख सकते हैं',
    g4: '4 चीज़ें जिन्हें आप छू सकते हैं (कपड़े, कुर्सी, दीवार)',
    g3: '3 आवाज़ें जो आप सुन सकते हैं (हवा, पंखा, अपनी सांस)',
    g2: '2 गहरी शांत सांसें लें और कंधे ढीले छोड़ें',
    g1: '1 सुरक्षित कदम — ऊपर "मुझे अभी मदद चाहिए" दबाएं',
    voiceSpeak: 'बोलकर लिखें',
    voiceListening: 'सुन रहे हैं...',
  },
  mr: {
    ...EN,
    appSubtitle: 'तातडीची SOS व नागरी मदत',
    calmModeBtn: 'मन शांत करा / सोपी मदत',
    emergencySosBtn: 'तातडीचे SOS',
    staffLoginBtn: 'अधिकारी / खाते लॉगिन',
    needHelpTitle: 'तातडीची मदत हवी आहे? SOS पाठवा',
    stepWhatEmergency: '1. कोणती आपत्कालीन परिस्थिती आहे?',
    stepTellUs: '2. थोडक्यात सांगा (टॅप करा किंवा बोला)',
    stepLocation: '3. तुमचे ठिकाण',
    detectGps: 'माझे GPS शोधा',
    sendSosNow: 'आताच SOS पाठवा',
    trackYourSos: 'तुमच्या SOS ची स्थिती पहा',
    safeShelters: 'जवळचे सुरक्षित निवारे व रुग्णालये',
    catFlood: 'पूर / पाण्यात अडकले',
    catMedical: 'वैद्यकीय आणीबाणी',
    catFire: 'आग / धूर',
    catAccident: 'रस्ता अपघात',
    catCivic: 'रस्ता / वीज समस्या',
    calmHeaderTitle: 'हळू श्वास घ्या. तुम्ही येथे सुरक्षित आहात.',
    breatheIn: 'हळूवार श्वास आत घ्या...',
    breatheHold: 'थोडा वेळ थांबा...',
    breatheOut: 'हळू श्वास बाहेर सोडा...',
    bigHelpNow: 'मला आत्ताच मदतीची गरज आहे',
    bigHurt: 'मला दुखापत झाली आहे / डॉक्टर हवेत',
    bigWater: 'माझ्या सभोवताली पूर / पाणी आहे',
    bigLost: 'मला गोंधळल्यासारखे / भीती वाटते',
    readAloudBtn: 'ऐका (आवाज मार्गदर्शन)',
    voiceSpeak: 'बोलून सांगा',
  },
  ta: {
    ...EN,
    appSubtitle: 'அவசர SOS மற்றும் நகர பாதுகாப்பு',
    calmModeBtn: 'மன அமைதி / எளிய உதவி',
    emergencySosBtn: 'அவசர SOS',
    staffLoginBtn: 'பணியாளர் உள்நுழைவு',
    needHelpTitle: 'இப்போதே உதவி தேவையா? அவசர SOS அனுப்பவும்',
    stepWhatEmergency: '1. என்ன அவசர நிலை?',
    stepLocation: '3. உங்கள் இடம்',
    detectGps: 'என் GPS ஐ கண்டறி',
    sendSosNow: 'உடனடியாக SOS அனுப்பு',
    trackYourSos: 'SOS நிலையை கண்காணிக்கவும்',
    safeShelters: 'அருகிலுள்ள முகாம்கள் & மருத்துவமனைகள்',
    catFlood: 'வெள்ளம் / சிக்கிய நிலை',
    catMedical: 'மருத்துவ அவசரம்',
    catFire: 'தீ / புகை',
    catAccident: 'சாலை விபத்து',
    catCivic: 'சாலை / மின்சார பிரச்சனை',
    calmHeaderTitle: 'மெதுவாக மூச்சு விடுங்கள். நீங்கள் பாதுகாப்பாக உள்ளீர்கள்.',
    breatheIn: 'மெதுவாக உள்ளே மூச்சு இழுங்கள்...',
    breatheHold: 'அமைதியாக பிடியுங்கள்...',
    breatheOut: 'மெதுவாக வெளியே விடுங்கள்...',
    bigHelpNow: 'எனக்கு இப்போதே உதவி தேவை',
    bigHurt: 'காயம் ஏற்பட்டுள்ளது / மருத்துவர் தேவை',
    bigWater: 'என்னை சுற்றி வெள்ளம் / தண்ணீர் உள்ளது',
    bigLost: 'நான் குழப்பமாக / பயமாக உணர்கிறேன்',
    readAloudBtn: 'கேளுங்கள் (குரல் வழிகாட்டி)',
    voiceSpeak: 'பேசி பதிவு செய்',
  },
  te: {
    ...EN,
    appSubtitle: 'అత్యవసర SOS & నగర భద్రత',
    calmModeBtn: 'ప్రశాంత మోడ్ / సులభ సహాయం',
    emergencySosBtn: 'అత్యవసర SOS',
    staffLoginBtn: 'సిబ్బంది లాగిన్',
    needHelpTitle: 'వెంటనే సహాయం కావాలా? SOS పంపండి',
    detectGps: 'నా GPS గుర్తించు',
    sendSosNow: 'వెంటనే SOS పంపండి',
    safeShelters: 'సమీప ఆశ్రయాలు & ఆసుపత్రులు',
    catFlood: 'వరద / చిక్కుకున్న వారు',
    catMedical: 'వైద్య అత్యవసరం',
    catFire: 'అగ్ని ప్రమాదం',
    catAccident: 'రోడ్డు ప్రమాదం',
    calmHeaderTitle: 'నెమ్మదిగా శ్వాస తీసుకోండి. మీరు సురక్షితంగా ఉన్నారు.',
    breatheIn: 'నెమ్మదిగా లోపలికి శ్వాస తీసుకోండి...',
    breatheHold: 'శాంతంగా ఆపండి...',
    breatheOut: 'నెమ్మదిగా బయటకు వదలండి...',
    bigHelpNow: 'నాకు ఇప్పుడే సహాయం కావాలి',
    bigHurt: 'గాయమైంది / డాక్టర్ కావాలి',
    bigWater: 'నా చుట్టూ వరద నీరు ఉంది',
    bigLost: 'నేను భయంగా / గందరగోళంగా ఉన్నాను',
    readAloudBtn: 'వినండి (వాయిస్ గైడ్)',
    voiceSpeak: 'మాట్లాడి చెప్పండి',
  },
  bn: {
    ...EN,
    appSubtitle: 'জরুরি SOS ও নাগরিক নিরাপত্তা',
    calmModeBtn: 'মন শান্ত করুন / সহজ সাহায্য',
    emergencySosBtn: 'জরুরি SOS',
    staffLoginBtn: 'স্টাফ লগইন',
    needHelpTitle: 'এখনই সাহায্য দরকার? জরুরি SOS পাঠান',
    detectGps: 'আমার GPS খুঁজুন',
    sendSosNow: 'এখনই জরুরি SOS পাঠান',
    safeShelters: 'কাছের আশ্রয়কেন্দ্র ও হাসপাতাল',
    catFlood: 'বন্যা / জলবন্দি',
    catMedical: 'চিকিৎসা জরুরি',
    catFire: 'আগুন / ধোঁয়া',
    catAccident: 'সড়ক দুর্ঘটনা',
    calmHeaderTitle: 'ধীরে ধীরে শ্বাস নিন। আপনি এখানে নিরাপদ।',
    breatheIn: 'ধীরে শ্বাস ভেতরে নিন...',
    breatheHold: 'শান্তভাবে ধরে রাখুন...',
    breatheOut: 'ধীরে শ্বাস বাইরে ছাড়ুন...',
    bigHelpNow: 'আমার এখনই সাহায্য দরকার',
    bigHurt: 'আমি আহত / ডাক্তার দরকার',
    bigWater: 'আমার চারপাশে বন্যা / জল',
    bigLost: 'আমি বিভ্রান্ত / ভয় পাচ্ছি',
    readAloudBtn: 'শুনুন (ভয়েস গাইড)',
    voiceSpeak: 'মুখে বলুন',
  },
  gu: {
    ...EN,
    calmModeBtn: 'મન શાંત કરો / સરળ મદદ',
    emergencySosBtn: 'કટોકટી SOS',
    staffLoginBtn: 'સ્ટાફ લૉગિન',
    needHelpTitle: 'તાત્કાલિક મદદ જોઈએ છે? SOS મોકલો',
    detectGps: 'મારું GPS શોધો',
    sendSosNow: 'હમણાં જ SOS મોકલો',
    calmHeaderTitle: 'ધીમેથી શ્વાસ લો. તમે અહીં સુરક્ષિત છો.',
    breatheIn: 'ધીમેથી શ્વાસ અંદર લો...',
    breatheHold: 'શાંતિથી રોકો...',
    breatheOut: 'ધીમેથી શ્વાસ બહાર કાઢો...',
    bigHelpNow: 'મને અત્યારે જ મદદ જોઈએ છે',
    readAloudBtn: 'સાંભળો (વૉઇસ ગાઇડ)',
  },
  kn: {
    ...EN,
    calmModeBtn: 'ಮನಸ್ಸು ಶಾಂತಗೊಳಿಸಿ / ಸುಲಭ ಸಹಾಯ',
    emergencySosBtn: 'ತುರ್ತು SOS',
    staffLoginBtn: 'ಸಿಬ್ಬಂದಿ ಲಾಗಿನ್',
    needHelpTitle: 'ಈಗಲೇ ಸಹಾಯ ಬೇಕೇ? ತುರ್ತು SOS ಕಳುಹಿಸಿ',
    detectGps: 'ನನ್ನ GPS ಪತ್ತೆ ಮಾಡಿ',
    sendSosNow: 'ಈಗಲೇ SOS ಕಳುಹಿಸಿ',
    calmHeaderTitle: 'ನಿಧಾನವಾಗಿ ಉಸಿರಾಡಿ. ನೀವು ಇಲ್ಲಿ ಸುರಕ್ಷಿತವಾಗಿದ್ದೀರಿ.',
    breatheIn: 'ನಿಧಾನವಾಗಿ ಉಸಿರು ಒಳಗೆ ತೆಗೆದುಕೊಳ್ಳಿ...',
    breatheHold: 'ಶಾಂತವಾಗಿ ಹಿಡಿದಿಟ್ಟುಕೊಳ್ಳಿ...',
    breatheOut: 'ನಿಧಾನವಾಗಿ ಉಸಿರು ಹೊರಗೆ ಬಿಡಿ...',
    bigHelpNow: 'ನನಗೆ ಈಗಲೇ ಸಹಾಯ ಬೇಕು',
    readAloudBtn: 'ಕೇಳಿ (ಧ್ವನಿ ಮಾರ್ಗದರ್ಶಿ)',
  },
  ml: {
    ...EN,
    calmModeBtn: 'മനസ്സ് ശാന്തമാക്കുക / എളുപ്പ സഹായം',
    emergencySosBtn: 'അടിയന്തര SOS',
    staffLoginBtn: 'സ്റ്റാഫ് ലോഗിൻ',
    needHelpTitle: 'ഇപ്പോൾ സഹായം വേണോ? അടിയന്തര SOS അയയ്ക്കുക',
    detectGps: 'എന്റെ GPS കണ്ടെത്തുക',
    sendSosNow: 'ഇപ്പോൾ തന്നെ SOS അയയ്ക്കുക',
    calmHeaderTitle: 'സാവധാനം ശ്വസിക്കുക. നിങ്ങൾ ഇവിടെ സുരക്ഷിതനാണ്.',
    breatheIn: 'സാവധാനം ശ്വാസം ഉള്ളിലേക്ക് എടുക്കുക...',
    breatheHold: 'ശാന്തമായി പിടിച്ചു നിർത്തുക...',
    breatheOut: 'സാവധാനം ശ്വാസം പുറത്തേക്ക് വിടുക...',
    bigHelpNow: 'എനിക്ക് ഇപ്പോൾ തന്നെ സഹായം വേണം',
    readAloudBtn: 'കേൾക്കുക (വോയ്‌സ് ഗൈഡ്)',
  },
};

const LANG_STORAGE_KEY = 'aura_ui_language';

interface I18nContextValue {
  lang: IndianLangCode;
  setLang: (code: IndianLangCode) => void;
  speechLocale: string;
  t: (key: string) => string;
  speakText: (text: string) => void;
  stopSpeaking: () => void;
  isSpeaking: boolean;
}

const I18nContext = createContext<I18nContextValue | undefined>(undefined);

export function I18nProvider({ children }: { children: React.ReactNode }) {
  const [lang, setLangState] = useState<IndianLangCode>(() => {
    const saved = localStorage.getItem(LANG_STORAGE_KEY) as IndianLangCode | null;
    return saved && TRANSLATIONS[saved] ? saved : 'en';
  });
  const [isSpeaking, setIsSpeaking] = useState(false);

  const setLang = useCallback((code: IndianLangCode) => {
    setLangState(code);
    localStorage.setItem(LANG_STORAGE_KEY, code);
  }, []);

  const currentOpt = INDIAN_LANGUAGES.find((l) => l.code === lang) || INDIAN_LANGUAGES[0];

  const t = useCallback(
    (key: string) => TRANSLATIONS[lang]?.[key] ?? EN[key] ?? key,
    [lang]
  );

  const stopSpeaking = useCallback(() => {
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setIsSpeaking(false);
  }, []);

  const speakText = useCallback(
    (text: string) => {
      if (!('speechSynthesis' in window)) return;
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = currentOpt.speechLocale;
      utterance.rate = 0.88; // Slightly slower & calming cadence
      utterance.pitch = 0.96;
      utterance.onend = () => setIsSpeaking(false);
      utterance.onerror = () => setIsSpeaking(false);
      setIsSpeaking(true);
      window.speechSynthesis.speak(utterance);
    },
    [currentOpt.speechLocale]
  );

  return (
    <I18nContext.Provider
      value={{
        lang,
        setLang,
        speechLocale: currentOpt.speechLocale,
        t,
        speakText,
        stopSpeaking,
        isSpeaking,
      }}
    >
      {children}
    </I18nContext.Provider>
  );
}

export function useI18n() {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error('useI18n must be used inside I18nProvider');
  return ctx;
}
