import React, { useEffect, useRef, useState } from 'react';
import {
  HeartHandshake,
  Volume2,
  VolumeX,
  Play,
  Pause,
  PhoneCall,
  CheckCircle2,
  Sparkles,
  LifeBuoy,
  Waves,
  HeartPulse,
  Compass,
  Wind,
} from 'lucide-react';
import { useI18n } from '../i18n/I18nContext';

interface CalmPanicCompanionProps {
  onOneTapSos: (category: string, simpleMessage: string) => Promise<void>;
  sosSending?: boolean;
  lastTrackingCode?: string | null;
  offlineSaved?: string | null;
}

type BreathPhase = 'INHALE' | 'HOLD' | 'EXHALE' | 'REST';

const PHASE_TIMINGS: Array<{ phase: BreathPhase; seconds: number }> = [
  { phase: 'INHALE', seconds: 4 },
  { phase: 'HOLD', seconds: 4 },
  { phase: 'EXHALE', seconds: 6 },
  { phase: 'REST', seconds: 2 },
];

export function CalmPanicCompanion({
  onOneTapSos,
  sosSending = false,
  lastTrackingCode,
  offlineSaved,
}: CalmPanicCompanionProps) {
  const { t, speakText, stopSpeaking, isSpeaking } = useI18n();
  const [breathingActive, setBreathingActive] = useState(true);
  const [phaseIdx, setPhaseIdx] = useState(0);
  const [secInPhase, setSecInPhase] = useState(1);
  const [soundEnabled, setSoundEnabled] = useState(false);
  const [checkedSteps, setCheckedSteps] = useState<number[]>([]);
  const audioCtxRef = useRef<AudioContext | null>(null);

  const playSoftChime = (freq: number) => {
    if (!soundEnabled) return;
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      if (!audioCtxRef.current) {
        audioCtxRef.current = new AudioCtx();
      }
      const ctx = audioCtxRef.current;
      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => undefined);
      }

      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now);

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(0.06, now + 0.45);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 2.4);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 2.5);
    } catch {
      // Ignore audio restrictions if browser blocks autoplay
    }
  };

  useEffect(() => {
    if (!breathingActive) return;

    const timer = window.setInterval(() => {
      setSecInPhase((prevSec) => {
        const currentPhase = PHASE_TIMINGS[phaseIdx];
        if (prevSec < currentPhase.seconds) {
          return prevSec + 1;
        }
        const nextIdx = (phaseIdx + 1) % PHASE_TIMINGS.length;
        setPhaseIdx(nextIdx);
        const nextPhase = PHASE_TIMINGS[nextIdx].phase;
        if (nextPhase === 'INHALE') playSoftChime(432);
        else if (nextPhase === 'EXHALE') playSoftChime(324);
        return 1;
      });
    }, 1000);

    return () => window.clearInterval(timer);
  }, [breathingActive, phaseIdx, soundEnabled]);

  const currentPhase = PHASE_TIMINGS[phaseIdx];
  const phaseLabel =
    currentPhase.phase === 'INHALE'
      ? t('breatheIn')
      : currentPhase.phase === 'HOLD'
        ? t('breatheHold')
        : currentPhase.phase === 'EXHALE'
          ? t('breatheOut')
          : t('restPause');

  const orbScaleClass =
    currentPhase.phase === 'INHALE'
      ? 'scale-125 bg-gradient-to-br from-teal-300/80 via-cyan-300/75 to-emerald-300/80'
      : currentPhase.phase === 'HOLD'
        ? 'scale-125 bg-gradient-to-br from-emerald-300/85 via-teal-200/85 to-sky-300/85'
        : currentPhase.phase === 'EXHALE'
          ? 'scale-90 bg-gradient-to-br from-cyan-400/50 via-teal-500/45 to-sky-500/50'
          : 'scale-90 bg-gradient-to-br from-slate-400/35 via-teal-600/35 to-cyan-600/35';

  const groundingSteps = [
    { num: 5, text: t('g5') },
    { num: 4, text: t('g4') },
    { num: 3, text: t('g3') },
    { num: 2, text: t('g2') },
    { num: 1, text: t('g1') },
  ];

  const toggleGroundStep = (num: number) => {
    setCheckedSteps((prev) => (prev.includes(num) ? prev.filter((x) => x !== num) : [...prev, num]));
  };

  return (
    <section className="space-y-6">
      {/* Gentle Calming Sanctuary Banner */}
      <div className="rounded-3xl overflow-hidden bg-gradient-to-br from-teal-950 via-slate-900 to-cyan-950 border border-teal-500/30 shadow-xl p-6 sm:p-8 text-white">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          {/* Animated 4-4-6 Breathing Sanctuary Orb */}
          <div className="lg:col-span-5 flex flex-col items-center justify-center py-4">
            <div className="relative w-56 h-56 flex items-center justify-center">
              {/* Outer soft ripples */}
              {breathingActive && (
                <>
                  <div className="absolute inset-0 rounded-full border border-teal-300/30 animate-aura-ripple" />
                  <div
                    className="absolute inset-3 rounded-full border border-cyan-300/25 animate-aura-ripple"
                    style={{ animationDelay: '2s' }}
                  />
                </>
              )}

              {/* Halo */}
              <div
                className={`w-40 h-40 rounded-full blur-md transition-all duration-[4000ms] ease-in-out ${
                  currentPhase.phase === 'INHALE' || currentPhase.phase === 'HOLD'
                    ? 'scale-125 bg-teal-400/30'
                    : 'scale-90 bg-cyan-500/15'
                }`}
              />

              {/* Breathing Sphere */}
              <div
                className={`absolute w-36 h-36 rounded-full shadow-2xl shadow-teal-500/25 border border-white/30 backdrop-blur-md flex flex-col items-center justify-center text-center px-3 transition-all ${
                  currentPhase.phase === 'EXHALE' ? 'duration-[6000ms]' : 'duration-[4000ms]'
                } ease-in-out ${orbScaleClass}`}
              >
                <Wind className="w-5 h-5 text-slate-900 mb-1 opacity-80" />
                <span className="text-2xl font-extrabold text-slate-950 tabular-nums">
                  {secInPhase} / {currentPhase.seconds}s
                </span>
                <span className="text-[11px] font-bold text-slate-900 leading-tight mt-0.5">
                  {currentPhase.phase}
                </span>
              </div>
            </div>

            <p className="mt-4 text-lg font-bold text-teal-200 tracking-wide text-center">
              {phaseLabel}
            </p>

            <div className="flex flex-wrap items-center justify-center gap-2 mt-4">
              <button
                type="button"
                onClick={() => setBreathingActive((a) => !a)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-white/10 hover:bg-white/20 border border-white/20 text-xs font-semibold transition"
              >
                {breathingActive ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                {breathingActive ? t('pauseBreathing') : t('startBreathing')}
              </button>

              <button
                type="button"
                onClick={() => {
                  const next = !soundEnabled;
                  setSoundEnabled(next);
                  if (next) playSoftChime(432);
                }}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full border text-xs font-semibold transition ${
                  soundEnabled
                    ? 'bg-teal-400/25 border-teal-300/60 text-teal-100'
                    : 'bg-white/10 border-white/20 text-slate-200 hover:bg-white/20'
                }`}
              >
                {soundEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
                {soundEnabled ? t('ambientAudioOn') : t('ambientAudioOff')}
              </button>
            </div>
          </div>

          {/* Right: Reassurance, Voice Guide & 1-Tap Picture Help */}
          <div className="lg:col-span-7 space-y-5">
            <div className="space-y-2">
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-teal-400/20 border border-teal-300/40 text-teal-200 text-xs font-semibold">
                <HeartHandshake className="w-4 h-4" />
                <span>AURA Calm &amp; Cognitive-Safe Mode</span>
              </div>
              <h1 className="text-2xl sm:text-3xl font-extrabold text-white leading-snug">
                {t('calmHeaderTitle')}
              </h1>
              <p className="text-sm text-teal-100/90 leading-relaxed">{t('calmHeaderSubtitle')}</p>
            </div>

            {/* Voice Listen Button */}
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() =>
                  isSpeaking
                    ? stopSpeaking()
                    : speakText(`${t('calmHeaderTitle')}. ${t('reassuranceText')}`)
                }
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-teal-500 hover:bg-teal-400 text-slate-950 font-bold text-sm shadow-lg transition"
              >
                {isSpeaking ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                {isSpeaking ? t('stopVoiceBtn') : t('readAloudBtn')}
              </button>

              <a
                href="tel:14416"
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white/15 hover:bg-white/25 border border-white/25 text-white font-bold text-sm transition"
              >
                <PhoneCall className="w-4 h-4 text-teal-300" />
                {t('callMentalHelpline')}
              </a>
            </div>

            {(lastTrackingCode || offlineSaved) && (
              <div className="p-4 rounded-2xl bg-emerald-500/20 border border-emerald-400/50 text-emerald-100 flex items-start gap-3">
                <CheckCircle2 className="w-5 h-5 text-emerald-300 shrink-0 mt-0.5" />
                <div className="text-sm">
                  <div className="font-bold">Help Request Received Safely</div>
                  {lastTrackingCode && (
                    <div className="font-mono text-xs mt-1">
                      Tracking Code: <b>{lastTrackingCode}</b> — Responders can see your request.
                    </div>
                  )}
                  {offlineSaved && <div className="text-xs mt-1">{offlineSaved}</div>}
                </div>
              </div>
            )}

            {/* Big Zero-Typing Picture SOS Buttons */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <button
                type="button"
                disabled={sosSending}
                onClick={() =>
                  onOneTapSos(
                    'OTHER',
                    'One-tap Assisted Help requested by distressed/overwhelmed citizen (requires calm contact)'
                  )
                }
                className="p-4 rounded-2xl bg-rose-500/90 hover:bg-rose-500 disabled:opacity-60 text-white text-left flex items-center gap-3.5 shadow-lg border border-rose-300/40 transition transform hover:-translate-y-0.5"
              >
                <div className="p-3 rounded-xl bg-white/20 shrink-0">
                  <LifeBuoy className="w-7 h-7" />
                </div>
                <div>
                  <div className="font-extrabold text-base leading-tight">{t('bigHelpNow')}</div>
                  <div className="text-xs text-rose-100 mt-0.5">1-Tap SOS • No typing needed</div>
                </div>
              </button>

              <button
                type="button"
                disabled={sosSending}
                onClick={() =>
                  onOneTapSos(
                    'MEDICAL',
                    'One-tap Assisted Medical / Pain / Panic emergency requested'
                  )
                }
                className="p-4 rounded-2xl bg-sky-600/90 hover:bg-sky-500 disabled:opacity-60 text-white text-left flex items-center gap-3.5 shadow-lg border border-sky-300/40 transition transform hover:-translate-y-0.5"
              >
                <div className="p-3 rounded-xl bg-white/20 shrink-0">
                  <HeartPulse className="w-7 h-7" />
                </div>
                <div>
                  <div className="font-extrabold text-base leading-tight">{t('bigHurt')}</div>
                  <div className="text-xs text-sky-100 mt-0.5">1-Tap Medical Dispatch</div>
                </div>
              </button>

              <button
                type="button"
                disabled={sosSending}
                onClick={() =>
                  onOneTapSos('FLOOD', 'One-tap Flood / Rising Water around user')
                }
                className="p-4 rounded-2xl bg-cyan-600/90 hover:bg-cyan-500 disabled:opacity-60 text-white text-left flex items-center gap-3.5 shadow-lg border border-cyan-300/40 transition transform hover:-translate-y-0.5"
              >
                <div className="p-3 rounded-xl bg-white/20 shrink-0">
                  <Waves className="w-7 h-7" />
                </div>
                <div>
                  <div className="font-extrabold text-base leading-tight">{t('bigWater')}</div>
                  <div className="text-xs text-cyan-100 mt-0.5">1-Tap Rescue Request</div>
                </div>
              </button>

              <button
                type="button"
                disabled={sosSending}
                onClick={() =>
                  onOneTapSos(
                    'OTHER',
                    'Citizen feels disoriented/lost or experiencing panic — please guide gently or connect caregiver'
                  )
                }
                className="p-4 rounded-2xl bg-indigo-600/90 hover:bg-indigo-500 disabled:opacity-60 text-white text-left flex items-center gap-3.5 shadow-lg border border-indigo-300/40 transition transform hover:-translate-y-0.5"
              >
                <div className="p-3 rounded-xl bg-white/20 shrink-0">
                  <Compass className="w-7 h-7" />
                </div>
                <div>
                  <div className="font-extrabold text-base leading-tight">{t('bigLost')}</div>
                  <div className="text-xs text-indigo-100 mt-0.5">Gentle Assisted Support</div>
                </div>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Interactive 5-4-3-2-1 Grounding Exercise */}
      <div className="rounded-3xl bg-white border border-teal-200 shadow-sm p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-extrabold text-slate-900 flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-teal-600" />
            {t('groundingTitle')}
          </h2>
          <span className="text-xs font-bold px-3 py-1 rounded-full bg-teal-50 text-teal-800 border border-teal-200">
            {checkedSteps.length} / 5 completed
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-5 gap-2.5">
          {groundingSteps.map((step) => {
            const done = checkedSteps.includes(step.num);
            return (
              <button
                key={step.num}
                type="button"
                onClick={() => {
                  toggleGroundStep(step.num);
                  speakText(step.text);
                }}
                className={`p-3.5 rounded-2xl border-2 text-left transition flex flex-col justify-between gap-2 ${
                  done
                    ? 'bg-teal-50 border-teal-500 text-teal-950 shadow-sm'
                    : 'bg-slate-50 border-slate-200 text-slate-800 hover:border-teal-300'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span
                    className={`w-7 h-7 rounded-full flex items-center justify-center text-sm font-extrabold ${
                      done ? 'bg-teal-600 text-white' : 'bg-slate-200 text-slate-700'
                    }`}
                  >
                    {step.num}
                  </span>
                  {done && <CheckCircle2 className="w-4 h-4 text-teal-600" />}
                </div>
                <p className="text-xs font-semibold leading-snug">{step.text}</p>
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}
