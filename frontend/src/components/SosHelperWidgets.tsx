import React, { useState } from 'react';
import { Mic, MicOff, Check } from 'lucide-react';

export const AREA_PRESETS = [
  { label: 'Riverfront Lowlands (Near Main Road)', lat: 37.7742, lng: -122.4210 },
  { label: 'Central Crossing', lat: 37.7750, lng: -122.4150 },
  { label: 'Metro General Hospital Area', lat: 37.7770, lng: -122.4040 },
  { label: 'Highland Community Shelter Area', lat: 37.7820, lng: -122.4020 },
  { label: 'Civic Plaza & Substation', lat: 37.7810, lng: -122.4200 },
  { label: 'South Harbor', lat: 37.7670, lng: -122.4140 },
  { label: 'West Emergency Depot', lat: 37.7700, lng: -122.4300 },
];

export const EMERGENCY_TYPES = [
  { id: 'FLOOD', label: 'Flood / Trapped', emoji: '🌊', color: 'border-sky-500 bg-sky-50 text-sky-900' },
  { id: 'MEDICAL', label: 'Medical Emergency', emoji: '🚑', color: 'border-rose-500 bg-rose-50 text-rose-900' },
  { id: 'FIRE', label: 'Fire / Smoke', emoji: '🔥', color: 'border-orange-500 bg-orange-50 text-orange-900' },
  { id: 'ACCIDENT', label: 'Road Accident', emoji: '🚗', color: 'border-amber-500 bg-amber-50 text-amber-900' },
  { id: 'CIVIC_INFRASTRUCTURE', label: 'Road / Utility Issue', emoji: '🛣️', color: 'border-slate-500 bg-slate-100 text-slate-900' },
];

export const SITUATION_CHIPS = [
  'People trapped inside',
  'Water rising rapidly',
  'Road completely blocked',
  'Person injured — need ambulance',
  'Power lines down',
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
    recognition.lang = 'en-US';
    recognition.interimResults = false;
    setListening(true);
    recognition.onresult = (event) => {
      const text = event.results[0]?.[0]?.transcript || '';
      if (text) onTranscript(text);
    };
    recognition.onerror = () => setListening(false);
    recognition.onend = () => setListening(false);
    recognition.start();
  };

  if (unsupported) {
    return (
      <span className="text-[11px] text-slate-500">Voice input unavailable on this browser</span>
    );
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
      {listening ? 'Listening...' : 'Speak Details'}
    </button>
  );
}
