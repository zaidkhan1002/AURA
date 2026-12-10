import React, { useState } from 'react';
import { Mic, MicOff, Check } from 'lucide-react';
import { useI18n } from '../i18n/I18nContext';

export const AREA_PRESETS = [
  { label: 'Riverfront Lowlands (Near Main Road)', lat: 37.7742, lng: -122.421 },
  { label: 'Central Crossing', lat: 37.775, lng: -122.415 },
  { label: 'Metro General Hospital Area', lat: 37.777, lng: -122.404 },
  { label: 'Highland Community Shelter Area', lat: 37.782, lng: -122.402 },
  { label: 'Civic Plaza & Substation', lat: 37.781, lng: -122.42 },
  { label: 'South Harbor', lat: 37.767, lng: -122.414 },
  { label: 'West Emergency Depot', lat: 37.77, lng: -122.43 },
  { label: 'New Delhi Central (India)', lat: 28.6139, lng: 77.209 },
  { label: 'Mumbai Metro (India)', lat: 19.076, lng: 72.8777 },
  { label: 'Bengaluru Metro (India)', lat: 12.9716, lng: 77.5946 },
  { label: 'Chennai Metro (India)', lat: 13.0827, lng: 80.2707 },
  { label: 'Kolkata Metro (India)', lat: 22.5726, lng: 88.3639 },
  { label: 'Hyderabad Metro (India)', lat: 17.385, lng: 78.4867 },
];

export const EMERGENCY_TYPES = [
  { id: 'FLOOD', labelKey: 'catFlood', label: 'Flood / Trapped', emoji: '🌊', color: 'border-sky-500 bg-sky-50 text-sky-900' },
  { id: 'MEDICAL', labelKey: 'catMedical', label: 'Medical Emergency', emoji: '🚑', color: 'border-rose-500 bg-rose-50 text-rose-900' },
  { id: 'FIRE', labelKey: 'catFire', label: 'Fire / Smoke', emoji: '🔥', color: 'border-orange-500 bg-orange-50 text-orange-900' },
  { id: 'ACCIDENT', labelKey: 'catAccident', label: 'Road Accident', emoji: '🚗', color: 'border-amber-500 bg-amber-50 text-amber-900' },
  { id: 'LANDSLIDE', labelKey: 'catLandslide', label: 'Landslide / Collapse', emoji: '⛰️', color: 'border-stone-500 bg-stone-100 text-stone-900' },
  { id: 'POWER_OUTAGE', labelKey: 'catPower', label: 'Power / Wire Down', emoji: '⚡', color: 'border-yellow-500 bg-yellow-50 text-yellow-900' },
  { id: 'CIVIC_INFRASTRUCTURE', labelKey: 'catCivic', label: 'Road / Utility Issue', emoji: '🛣️', color: 'border-slate-500 bg-slate-100 text-slate-900' },
];

export const SITUATION_CHIPS = [
  'People trapped inside',
  'Water rising rapidly',
  'Road completely blocked',
  'Person injured — need ambulance',
  'Power lines down',
  'Senior citizen or child needs evacuation',
];

const STEPS = [
  { key: 'SUBMITTED', label: 'Sent' },
  { key: 'UNDER_VERIFICATION', label: 'Reviewing' },
  { key: 'VERIFIED', label: 'Verified' },
  { key: 'ASSIGNED', label: 'Help Assigned' },
  { key: 'IN_PROGRESS', label: 'Team On Way' },
  { key: 'RESOLVED', label: 'Resolved' },
];

export function IncidentProgressStepper({ status }: { status: string }) {
  if (status === 'REJECTED') {
    return (
      <div className="px-3 py-2 rounded-lg bg-rose-100 border border-rose-300 text-rose-900 text-xs font-semibold">
        Marked as Closed / Not Verified by Command Operator
      </div>
    );
  }

  const activeIdx = Math.max(
    0,
    STEPS.findIndex((s) => s.key === status)
  );

  return (
    <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5">
      {STEPS.map((step, idx) => {
        const done = idx <= activeIdx;
        const current = idx === activeIdx;
        return (
          <div
            key={step.key}
            className={`p-2 rounded-lg border text-center text-[11px] font-semibold transition ${
              current
                ? 'bg-cyan-600 text-white border-cyan-700 shadow-sm'
                : done
                  ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                  : 'bg-slate-100 text-slate-400 border-slate-200'
            }`}
          >
            <div className="flex items-center justify-center gap-1">
              {done && !current && <Check className="w-3 h-3" />}
              <span>{step.label}</span>
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function VoiceDictateButton({ onTranscript }: { onTranscript: (text: string) => void }) {
  const { speechLocale, t } = useI18n();
  const [listening, setListening] = useState(false);
  const [unsupported, setUnsupported] = useState(false);

  const handleToggle = () => {
    const SpeechRec =
      (window as unknown as { SpeechRecognition?: new () => unknown; webkitSpeechRecognition?: new () => unknown })
        .SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => unknown }).webkitSpeechRecognition;

    if (!SpeechRec) {
      setUnsupported(true);
      return;
    }

    const recognition = new SpeechRec() as {
      lang: string;
      interimResults: boolean;
      onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
      onerror: () => void;
      onend: () => void;
      start: () => void;
    };
    recognition.lang = speechLocale || 'en-IN';
    recognition.interimResults = false;
    setListening(true);
    recognition.onresult = (event) => {
      const text = event.results[0]?.[0]?.transcript || '';
      if (text) onTranscript(text);
    };
    recognition.onerror = () => setListening(false);
    recognition.onend = () => setListening(false);
    try {
      recognition.start();
    } catch {
      setListening(false);
    }
  };

  if (unsupported) {
    return <span className="text-[11px] text-slate-500">Voice input unavailable on this browser</span>;
  }

  return (
    <button
      type="button"
      onClick={handleToggle}
      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition ${
        listening
          ? 'bg-rose-600 text-white border-rose-700 animate-pulse'
          : 'bg-white text-slate-800 border-slate-300 hover:bg-slate-100'
      }`}
    >
      {listening ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5 text-rose-600" />}
      {listening ? t('voiceListening') : `${t('voiceSpeak')} (${speechLocale})`}
    </button>
  );
}
