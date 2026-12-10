import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Shield,
  AlertOctagon,
  MapPin,
  Wifi,
  WifiOff,
  PhoneCall,
  MessageSquare,
  Search,
  LogIn,
  UserPlus,
  RefreshCw,
  Upload,
  CheckCircle2,
  Clock,
  Hospital,
  Settings,
  HeartHandshake,
  Navigation,
  Volume2,
} from 'lucide-react';
import { api, getApiOrigin } from '../api/client';
import {
  enqueueOfflineItem,
  getCachedFacilities,
  getOfflineQueue,
  getSimulatedOfflineMode,
  isAppOnline,
  isNetworkFailure,
  OfflineQueueItem,
  saveCachedFacilities,
  saveOfflineQueue,
  setSimulatedOfflineMode,
} from '../api/offlineQueue';
import { useAuth, getHomePathForRole } from '../auth/AuthContext';
import { useI18n } from '../i18n/I18nContext';
import type { FacilityRecord, HelplineRecord } from '../types/aura';
import { CalmPanicCompanion } from '../components/CalmPanicCompanion';
import { LanguageSwitcher } from '../components/LanguageSwitcher';
import {
  AREA_PRESETS,
  EMERGENCY_TYPES,
  IncidentProgressStepper,
  SITUATION_CHIPS,
  VoiceDictateButton,
} from '../components/SosHelperWidgets';
import {
  ClientLocationProvenance,
  extractLocationFromFileOffline,
  extractLocationFromTextOffline,
  getLastKnownGps,
  saveLastKnownGps,
} from '../utils/clientLocationExtractor';

const DEMO_ACCOUNTS = [
  { label: 'Citizen', email: 'citizen@aura.local' },
  { label: 'Command Operator', email: 'operator@aura.local' },
  { label: 'Dispatcher', email: 'dispatcher@aura.local' },
  { label: 'Field Boat-1', email: 'responder1@aura.local' },
  { label: 'Field Medic-2', email: 'responder2@aura.local' },
  { label: 'Field Utility-3', email: 'responder3@aura.local' },
  { label: 'Field Fire-4', email: 'responder4@aura.local' },
  { label: 'Admin', email: 'admin@aura.local' },
];

const DEFAULT_HELPLINES: HelplineRecord[] = [
  { id: '112', number: '112', label: 'National Emergency (Police / Fire / Rescue)', category: 'ALL' },
  { id: '108', number: '108', label: 'Emergency Medical & Ambulance', category: 'MEDICAL' },
  { id: '101', number: '101', label: 'Fire & Rescue Services', category: 'FIRE' },
  { id: '1070', number: '1070', label: 'Disaster Management / Flood Relief', category: 'DISASTER' },
  { id: '14416', number: '14416', label: 'Tele-MANAS 24x7 Mental Health & Panic Care', category: 'MENTAL_HEALTH' },
];

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read attachment'));
    reader.readAsDataURL(file);
  });
}

export function LoginPage() {
  const { login, register } = useAuth();
  const { t, speakText } = useI18n();
  const navigate = useNavigate();

  const [entryMode, setEntryMode] = useState<'sos' | 'calm' | 'auth'>('sos');

  // SOS State (No login required)
  const [sosCategory, setSosCategory] = useState('FLOOD');
  const [sosDescription, setSosDescription] = useState('');
  const [sosArea, setSosArea] = useState(AREA_PRESETS[0].label);
  const [sosLat, setSosLat] = useState(AREA_PRESETS[0].lat);
  const [sosLng, setSosLng] = useState(AREA_PRESETS[0].lng);
  const [locationSource, setLocationSource] = useState<ClientLocationProvenance>('MANUAL_SELECTION');
  const [gpsStatus, setGpsStatus] = useState('Using selected area (or auto-extracted from text/photo/video)');
  const [reporterName, setReporterName] = useState('');
  const [reporterPhone, setReporterPhone] = useState('');
  const [sosFile, setSosFile] = useState<File | null>(null);
  const [sosSending, setSosSending] = useState(false);
  const [sosResult, setSosResult] = useState<{ trackingCode: string; id: string } | null>(null);
  const [sosError, setSosError] = useState('');
  const [sosNotice, setSosNotice] = useState('');

  // Offline / Sync / Cached Shelters / Helplines
  const [simOffline, setSimOffline] = useState(getSimulatedOfflineMode());
  const [browserOnline, setBrowserOnline] = useState(navigator.onLine);
  const [queue, setQueue] = useState<OfflineQueueItem[]>(getOfflineQueue());
  const [syncing, setSyncing] = useState(false);
  const [facilities, setFacilities] = useState<FacilityRecord[]>(
    getCachedFacilities<FacilityRecord>()
  );
  const [helplines, setHelplines] = useState<HelplineRecord[]>(DEFAULT_HELPLINES);

  // Public SOS Tracker
  const [trackCodeInput, setTrackCodeInput] = useState('');
  const [trackedSos, setTrackedSos] = useState<Awaited<ReturnType<typeof api.trackPublicSos>> | null>(
    null
  );
  const [trackError, setTrackError] = useState('');

  // Staff / Registered Login State
  const [authTab, setAuthTab] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('operator@aura.local');
  const [password, setPassword] = useState('AuraPass123!');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [authError, setAuthError] = useState('');
  const [authSubmitting, setAuthSubmitting] = useState(false);

  // Mobile / Custom Server URL & DB Info Settings
  const [showServerConfig, setShowServerConfig] = useState(false);
  const [serverUrlInput, setServerUrlInput] = useState(
    () => localStorage.getItem('aura_server_url') || getApiOrigin() || ''
  );
  const [serverTestMsg, setServerTestMsg] = useState('');

  const onlineNow = browserOnline && !simOffline;

  // Load & cache public hospitals/shelters & helplines
  useEffect(() => {
    if (!onlineNow) return;
    api
      .listPublicFacilities(sosLat, sosLng)
      .then((list) => {
        setFacilities(list);
        saveCachedFacilities(list);
      })
      .catch(() => undefined);

    api
      .listHelplines()
      .then((list) => setHelplines(list))
      .catch(() => undefined);
  }, [onlineNow, sosLat, sosLng]);

  const syncPublicQueue = useCallback(async () => {
    const pending = getOfflineQueue().filter(
      (q) => q.status === 'PENDING' && q.channel === 'PUBLIC_SOS' && q.entityType === 'INCIDENT_REPORT'
    );
    if (pending.length === 0 || !isAppOnline()) return;

    setSyncing(true);
    try {
      const res = await api.syncPublicSosBatch(
        pending.map((p) => ({
          idempotencyKey: p.idempotencyKey,
          clientLocalId: p.clientLocalId,
          entityType: 'INCIDENT_REPORT',
          payload: p.payload,
        }))
      );
      const updated = getOfflineQueue().map((q) => {
        const match = res.results.find((r) => r.clientLocalId === q.clientLocalId);
        if (!match) return q;
        return {
          ...q,
          status: match.status,
          serverEntityId: match.serverEntityId,
          trackingCode: match.trackingCode,
          errorMessage: match.conflictDetails,
        };
      });
      saveOfflineQueue(updated);
      setQueue(updated);
      const syncedItems = res.results.filter((r) => r.status === 'SYNCED');
      if (syncedItems.length > 0) {
        setSosNotice(
          `Signal restored! Sent ${syncedItems.length} offline SOS report(s). Tracking: ${syncedItems
            .map((s) => s.trackingCode || s.serverEntityId)
            .join(', ')}`
        );
        if (syncedItems[0]?.trackingCode) {
          setTrackCodeInput(syncedItems[0].trackingCode);
        }
      }
    } catch {
      // Remain queued until network truly stabilizes
    } finally {
      setSyncing(false);
    }
  }, []);

  useEffect(() => {
    const onOnline = () => {
      setBrowserOnline(true);
      if (!getSimulatedOfflineMode()) syncPublicQueue();
    };
    const onOffline = () => setBrowserOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [syncPublicQueue]);

  const handleToggleOffline = () => {
    const next = !simOffline;
    setSimulatedOfflineMode(next);
    setSimOffline(next);
    if (!next && navigator.onLine) {
      syncPublicQueue();
    }
  };

  const handleDetectGps = () => {
    if (!navigator.geolocation) {
      const cached = getLastKnownGps();
      if (cached) {
        setSosLat(cached.lat);
        setSosLng(cached.lng);
        setSosArea(cached.label);
        setLocationSource('OFFLINE_CACHED_GPS');
        setGpsStatus(`Loaded cached device location (${cached.lat}, ${cached.lng})`);
      } else {
        setGpsStatus('GPS not supported in this browser; select area or attach geotagged photo/video.');
      }
      return;
    }
    setGpsStatus('Acquiring Satellite GNSS / Device GPS...');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(4));
        const lng = Number(pos.coords.longitude.toFixed(4));
        setSosLat(lat);
        setSosLng(lng);
        setSosArea(`Satellite GPS (${lat}, ${lng})`);
        setLocationSource('GNSS_SATELLITE_GPS');
        saveLastKnownGps(lat, lng, `Satellite GPS (${lat}, ${lng})`);
        setGpsStatus(
          `Satellite GNSS locked (${lat}, ${lng}${pos.coords.accuracy ? `, ±${Math.round(pos.coords.accuracy)}m` : ''})`
        );
      },
      () => {
        const cached = getLastKnownGps();
        if (cached) {
          setSosLat(cached.lat);
          setSosLng(cached.lng);
          setSosArea(cached.label);
          setLocationSource('OFFLINE_CACHED_GPS');
          setGpsStatus(`GPS denied; using cached device GPS (${cached.lat}, ${cached.lng})`);
        } else {
          setGpsStatus('GPS permission denied; using area landmark or text/media location.');
        }
      },
      { enableHighAccuracy: true, timeout: 7000 }
    );
  };

  const handleAreaChange = (label: string) => {
    setSosArea(label);
    const preset = AREA_PRESETS.find((a) => a.label === label);
    if (preset) {
      setSosLat(preset.lat);
      setSosLng(preset.lng);
      setLocationSource('MANUAL_SELECTION');
      setGpsStatus(`Location set to ${preset.label}`);
    }
  };

  const handleDescriptionChange = (val: string) => {
    setSosDescription(val);
    const textLoc = extractLocationFromTextOffline(val);
    if (
      textLoc &&
      locationSource !== 'IMAGE_EXIF_GPS' &&
      locationSource !== 'VIDEO_METADATA_GPS' &&
      locationSource !== 'GNSS_SATELLITE_GPS'
    ) {
      setSosLat(textLoc.latitude);
      setSosLng(textLoc.longitude);
      setSosArea(textLoc.address);
      setLocationSource(textLoc.provenance);
      setGpsStatus(`Auto-extracted from text: ${textLoc.address}`);
    }
  };

  const handleSosMediaSelect = async (selectedFile: File | null) => {
    setSosFile(selectedFile);
    if (!selectedFile) return;
    const mediaLoc = await extractLocationFromFileOffline(selectedFile);
    if (mediaLoc) {
      setSosLat(mediaLoc.latitude);
      setSosLng(mediaLoc.longitude);
      setSosArea(mediaLoc.address);
      setLocationSource(mediaLoc.provenance);
      setGpsStatus(
        `${mediaLoc.provenance === 'VIDEO_METADATA_GPS' ? 'Video' : 'Photo'} GPS locked from ${selectedFile.name}: ${mediaLoc.latitude}, ${mediaLoc.longitude}`
      );
    }
  };

  const saveOfflineSos = async (effectiveDesc: string, reportedAt: string, catOverride?: string) => {
    const activeCat = catOverride || sosCategory;
    let offlineAttachments: Array<{ fileName: string; mimeType: string; base64Data: string }> = [];
    if (sosFile) {
      try {
        const dataUrl = await fileToDataUrl(sosFile);
        offlineAttachments = [
          {
            fileName: sosFile.name,
            mimeType: sosFile.type || 'application/octet-stream',
            base64Data: dataUrl,
          },
        ];
      } catch {
        // Proceed without attachment
      }
    }

    const contactSuffix = [
      reporterName ? `Contact: ${reporterName}` : null,
      reporterPhone ? `Phone: ${reporterPhone}` : null,
    ]
      .filter(Boolean)
      .join(' | ');

    const queued = enqueueOfflineItem(
      'INCIDENT_REPORT',
      {
        category: activeCat,
        description: contactSuffix ? `${effectiveDesc} (${contactSuffix})` : effectiveDesc,
        severity: activeCat === 'CIVIC_INFRASTRUCTURE' ? 'MEDIUM' : 'CRITICAL',
        latitude: sosLat,
        longitude: sosLng,
        address: sosArea,
        reportedAt,
        attachments: offlineAttachments,
      },
      'PUBLIC_SOS'
    );

    setQueue(getOfflineQueue());
    setSosDescription('');
    setSosFile(null);
    setSosNotice(
      `Saved safely on this device (${queued.clientLocalId}). It is NOT delivered yet and will send automatically when signal returns, or tap "Send via SMS" below.`
    );
  };

  const dispatchSosPayload = async (cat: string, effectiveDesc: string) => {
    setSosError('');
    setSosNotice('');
    setSosResult(null);
    setSosSending(true);
    const reportedAt = new Date().toISOString();

    if (!isAppOnline()) {
      await saveOfflineSos(effectiveDesc, reportedAt, cat);
      setSosSending(false);
      return;
    }

    try {
      const fd = new FormData();
      fd.append('category', cat);
      fd.append('severity', cat === 'CIVIC_INFRASTRUCTURE' ? 'MEDIUM' : 'CRITICAL');
      fd.append('description', effectiveDesc);
      fd.append('latitude', String(sosLat));
      fd.append('longitude', String(sosLng));
      fd.append('locationSource', locationSource);
      fd.append('address', sosArea);
      fd.append('reportedAt', reportedAt);
      if (reporterName.trim()) fd.append('reporterName', reporterName.trim());
      if (reporterPhone.trim()) fd.append('reporterPhone', reporterPhone.trim());
      if (sosFile) fd.append('attachments', sosFile);

      const res = await api.sendPublicSos(fd, crypto.randomUUID());
      setSosResult({ trackingCode: res.trackingCode, id: res.id });
      setTrackCodeInput(res.trackingCode);
      setSosDescription('');
      setSosFile(null);
      const okMsg = `SOS delivered to Command Centre! Save your tracking code: ${res.trackingCode}`;
      setSosNotice(okMsg);
      speakText(`Help request received safely. Your tracking code is ${res.trackingCode}.`);
    } catch (err) {
      if (isNetworkFailure(err)) {
        await saveOfflineSos(effectiveDesc, reportedAt, cat);
      } else {
        setSosError(err instanceof Error ? err.message : 'Unable to send SOS');
      }
    } finally {
      setSosSending(false);
    }
  };

  const handleSendSos = async (e: React.FormEvent) => {
    e.preventDefault();
    const effectiveDesc =
      sosDescription.trim() || `Emergency ${sosCategory} SOS requested at ${sosArea}`;
    await dispatchSosPayload(sosCategory, effectiveDesc);
  };

  const handleCalmOneTapSos = async (cat: string, simpleMessage: string) => {
    await dispatchSosPayload(cat, `${simpleMessage} at ${sosArea}`);
  };

  const handleTrackSos = async (e: React.FormEvent) => {
    e.preventDefault();
    setTrackError('');
    if (!trackCodeInput.trim()) return;
    try {
      const data = await api.trackPublicSos(trackCodeInput.trim());
      setTrackedSos(data);
    } catch (err) {
      setTrackedSos(null);
      setTrackError(err instanceof Error ? err.message : 'Tracking code not found');
    }
  };

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    setAuthSubmitting(true);
    try {
      const user =
        authTab === 'login'
          ? await login(email, password)
          : await register({ email, password, name, phone: phone || undefined });
      navigate(getHomePathForRole(user.role), { replace: true });
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Authentication failed');
    } finally {
      setAuthSubmitting(false);
    }
  };

  const pendingPublicSos = queue.filter((q) => q.channel === 'PUBLIC_SOS');
  const pendingCount = pendingPublicSos.filter((q) => q.status === 'PENDING').length;

  const smsBody = encodeURIComponent(
    `AURA SOS [${sosCategory}] at ${sosArea} (${sosLat},${sosLng}): ${
      sosDescription || 'Need immediate help'
    }${reporterPhone ? ` | Call: ${reporterPhone}` : ''}`
  );

  return (
    <div className="min-h-screen bg-slate-100 text-slate-900">
      {/* Top Emergency Header */}
      <header className="bg-slate-950 text-white border-b border-slate-800 sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Shield className="w-7 h-7 text-cyan-400" />
            <div>
              <span className="font-extrabold text-base tracking-wide">AURA</span>
              <span className="text-xs text-slate-400 ml-2 hidden sm:inline">
                {t('appSubtitle')}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <LanguageSwitcher />

            <button
              type="button"
              onClick={handleToggleOffline}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold border ${
                onlineNow
                  ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
                  : 'bg-amber-500/20 text-amber-300 border-amber-500/50'
              }`}
            >
              {onlineNow ? <Wifi className="w-3.5 h-3.5" /> : <WifiOff className="w-3.5 h-3.5" />}
              {onlineNow ? t('onlineLabel') : t('offlineLabel')}
            </button>

            <div className="flex flex-wrap rounded-lg bg-slate-900 p-0.5 border border-slate-800">
              <button
                type="button"
                onClick={() => setEntryMode('sos')}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold transition ${
                  entryMode === 'sos' ? 'bg-rose-600 text-white' : 'text-slate-300 hover:text-white'
                }`}
              >
                {t('emergencySosBtn')}
              </button>
              <button
                type="button"
                onClick={() => setEntryMode('calm')}
                className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-md text-xs font-semibold transition ${
                  entryMode === 'calm'
                    ? 'bg-teal-600 text-white'
                    : 'text-teal-300 hover:text-white hover:bg-teal-950/60'
                }`}
              >
                <HeartHandshake className="w-3.5 h-3.5" />
                {t('calmModeBtn')}
              </button>
              <button
                type="button"
                onClick={() => setEntryMode('auth')}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold transition ${
                  entryMode === 'auth' ? 'bg-cyan-600 text-white' : 'text-slate-300 hover:text-white'
                }`}
              >
                {t('staffLoginBtn')}
              </button>
            </div>

            <button
              type="button"
              onClick={() => setShowServerConfig((s) => !s)}
              title="Configure API Server URL & View Database Status"
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700"
            >
              <Settings className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Server</span>
            </button>
          </div>
        </div>

        {showServerConfig && (
          <div className="max-w-7xl mx-auto px-4 pb-3">
            <div className="p-3 rounded-xl bg-slate-900 border border-slate-700 flex flex-wrap items-center gap-2 text-xs">
              <span className="font-semibold text-cyan-300">Mobile / Local API Server URL:</span>
              <input
                type="url"
                value={serverUrlInput}
                onChange={(e) => setServerUrlInput(e.target.value)}
                placeholder="e.g. http://192.168.1.50:4000 or leave empty for default"
                className="flex-1 min-w-[220px] px-2.5 py-1.5 rounded bg-slate-950 border border-slate-700 text-white font-mono"
              />
              <button
                type="button"
                onClick={async () => {
                  const cleaned = serverUrlInput.trim().replace(/\/$/, '');
                  if (cleaned) localStorage.setItem('aura_server_url', cleaned);
                  else localStorage.removeItem('aura_server_url');
                  setServerTestMsg('Testing...');
                  try {
                    const h = await api.health();
                    setServerTestMsg(
                      `Connected: ${h.status} | DB: ${h.database} (${h.storage?.engine || 'Configured'}: ${h.storage?.location || 'active'}) | AI: ${h.aiService}`
                    );
                  } catch (err) {
                    setServerTestMsg(
                      `Failed: ${err instanceof Error ? err.message : 'Unreachable'}`
                    );
                  }
                }}
                className="px-3 py-1.5 rounded bg-cyan-600 hover:bg-cyan-500 text-white font-semibold"
              >
                Save &amp; Test DB
              </button>
              <button
                type="button"
                onClick={() => {
                  localStorage.removeItem('aura_server_url');
                  setServerUrlInput('');
                  setServerTestMsg('Reset to default');
                }}
                className="px-2.5 py-1.5 rounded bg-slate-800 text-slate-300"
              >
                Reset
              </button>
              {serverTestMsg && <span className="text-emerald-300 font-medium">{serverTestMsg}</span>}
            </div>
          </div>
        )}
      </header>

      {entryMode === 'calm' ? (
        <main className="max-w-6xl mx-auto px-4 py-6 space-y-6">
          <CalmPanicCompanion
            onOneTapSos={handleCalmOneTapSos}
            sosSending={sosSending}
            lastTrackingCode={sosResult?.trackingCode || null}
            offlineSaved={!onlineNow && sosNotice ? sosNotice : null}
          />
          {sosError && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-300 text-rose-900 text-sm font-medium">
              {sosError}
            </div>
          )}
          <div className="flex flex-wrap justify-between items-center gap-3 p-4 rounded-2xl bg-white border border-slate-200 text-xs">
            <div className="text-slate-600">
              Current Safety Location: <b className="text-slate-900">{sosArea}</b> ({sosLat}, {sosLng})
            </div>
            <button
              type="button"
              onClick={handleDetectGps}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white font-semibold"
            >
              <MapPin className="w-3.5 h-3.5" /> {t('detectGps')}
            </button>
          </div>
        </main>
      ) : entryMode === 'sos' ? (
        <main className="max-w-7xl mx-auto px-4 py-6 grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* LEFT: 1-Tap No-Account Emergency SOS */}
          <div className="lg:col-span-7 space-y-4">
            <div className="rounded-2xl bg-white border border-slate-200 shadow-sm p-5 sm:p-6 space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-rose-100 text-rose-800 text-xs font-bold">
                    <AlertOctagon className="w-3.5 h-3.5" /> {t('noSignupBadge')}
                  </span>
                  <h1 className="text-2xl font-extrabold text-slate-950 mt-2">
                    {t('needHelpTitle')}
                  </h1>
                  <p className="text-sm text-slate-600 mt-0.5">{t('needHelpSubtitle')}</p>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => speakText(`${t('needHelpTitle')}. ${t('needHelpSubtitle')}`)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold border border-slate-300"
                    title="Listen in selected language"
                  >
                    <Volume2 className="w-3.5 h-3.5 text-cyan-700" /> Listen
                  </button>
                  <button
                    type="button"
                    onClick={() => setEntryMode('calm')}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-teal-50 hover:bg-teal-100 text-teal-900 text-xs font-bold border border-teal-300"
                  >
                    <HeartHandshake className="w-3.5 h-3.5 text-teal-700" /> Feeling Panic?
                  </button>
                </div>
              </div>

              {sosError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-300 text-rose-900 text-sm font-medium">
                  {sosError}
                </div>
              )}

              {sosNotice && (
                <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-300 text-emerald-950 text-sm space-y-1">
                  <div className="flex items-center gap-2 font-bold">
                    <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                    <span>{sosNotice}</span>
                  </div>
                  {sosResult && (
                    <div className="text-xs font-mono bg-white px-3 py-2 rounded-lg border border-emerald-200 mt-2">
                      Tracking Code: <b className="text-base">{sosResult.trackingCode}</b>
                    </div>
                  )}
                </div>
              )}

              <form onSubmit={handleSendSos} className="space-y-4">
                {/* 1. Big Emergency Type Buttons */}
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-2">
                    {t('stepWhatEmergency')}
                  </label>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {EMERGENCY_TYPES.map((et) => (
                      <button
                        key={et.id}
                        type="button"
                        onClick={() => setSosCategory(et.id)}
                        className={`p-3 rounded-xl border-2 text-left transition flex items-center gap-2 font-bold text-xs sm:text-sm ${
                          sosCategory === et.id
                            ? `${et.color} ring-2 ring-offset-1 ring-slate-900`
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <span className="text-xl">{et.emoji}</span>
                        <span>{t(et.labelKey)}</span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* 2. Quick Situation Chips + Voice Input */}
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                    <label className="text-xs font-bold uppercase tracking-wider text-slate-600">
                      {t('stepTellUs')}
                    </label>
                    <VoiceDictateButton
                      onTranscript={(txt) =>
                        handleDescriptionChange(sosDescription ? `${sosDescription}. ${txt}` : txt)
                      }
                    />
                  </div>
                  <div className="flex flex-wrap gap-1.5 mb-2">
                    {SITUATION_CHIPS.map((chip) => (
                      <button
                        key={chip}
                        type="button"
                        onClick={() =>
                          handleDescriptionChange(sosDescription ? `${sosDescription}; ${chip}` : chip)
                        }
                        className="px-2.5 py-1 rounded-full text-xs font-medium bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-300"
                      >
                        + {chip}
                      </button>
                    ))}
                  </div>
                  <textarea
                    rows={2}
                    value={sosDescription}
                    onChange={(e) => handleDescriptionChange(e.target.value)}
                    placeholder="Optional: e.g. 4 people trapped near New Delhi / Riverfront Road..."
                    className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-slate-300 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-rose-500"
                  />
                </div>

                {/* 3. Simple Location Picker (Auto GPS or Landmark) */}
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="text-xs font-bold uppercase tracking-wider text-slate-600">
                      {t('stepLocation')}
                    </label>
                    <button
                      type="button"
                      onClick={handleDetectGps}
                      className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-cyan-600 hover:bg-cyan-700 text-white text-xs font-semibold"
                    >
                      <MapPin className="w-3.5 h-3.5" /> {t('detectGps')}
                    </button>
                  </div>
                  <select
                    value={AREA_PRESETS.some((a) => a.label === sosArea) ? sosArea : '__CUSTOM__'}
                    onChange={(e) => {
                      if (e.target.value !== '__CUSTOM__') handleAreaChange(e.target.value);
                    }}
                    className="w-full px-3 py-2 rounded-lg bg-white border border-slate-300 text-sm text-slate-900"
                  >
                    {!AREA_PRESETS.some((a) => a.label === sosArea) && (
                      <option value="__CUSTOM__">{sosArea}</option>
                    )}
                    {AREA_PRESETS.map((a) => (
                      <option key={a.label} value={a.label}>
                        {a.label}
                      </option>
                    ))}
                  </select>
                  <p className="text-xs text-slate-600">{gpsStatus}</p>
                </div>

                {/* 4. Optional Contact & Photo/Video */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <input
                    type="text"
                    value={reporterName}
                    onChange={(e) => setReporterName(e.target.value)}
                    placeholder="Your name (optional)"
                    className="px-3 py-2 rounded-lg bg-white border border-slate-300 text-sm text-slate-900"
                  />
                  <input
                    type="tel"
                    value={reporterPhone}
                    onChange={(e) => setReporterPhone(e.target.value)}
                    placeholder="Phone for callback (optional)"
                    className="px-3 py-2 rounded-lg bg-white border border-slate-300 text-sm text-slate-900"
                  />
                  <label className="flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-white border border-dashed border-slate-400 text-xs font-semibold text-slate-700 cursor-pointer hover:bg-slate-50">
                    <Upload className="w-4 h-4 text-cyan-700" />
                    <span className="truncate">{sosFile ? sosFile.name : 'Photo / Video'}</span>
                    <input
                      type="file"
                      accept="image/*,video/mp4,video/webm,video/quicktime,application/pdf"
                      className="hidden"
                      onChange={(e) => handleSosMediaSelect(e.target.files?.[0] || null)}
                    />
                  </label>
                </div>

                <button
                  type="submit"
                  disabled={sosSending}
                  className="w-full py-3.5 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-base font-extrabold shadow-md transition"
                >
                  {sosSending
                    ? 'Sending Emergency SOS...'
                    : onlineNow
                      ? t('sendSosNow')
                      : t('saveSosOffline')}
                </button>
              </form>

              {/* Emergency Offline / SMS Fallback Bar */}
              <div className="pt-3 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="text-slate-600 font-medium">
                  No internet? Use SMS or direct emergency call:
                </span>
                <div className="flex items-center gap-2">
                  <a
                    href={`sms:112?body=${smsBody}`}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-100 hover:bg-amber-200 text-amber-950 font-bold border border-amber-300"
                  >
                    <MessageSquare className="w-3.5 h-3.5" /> {t('smsRelay')}
                  </a>
                  <a
                    href="tel:112"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-bold"
                  >
                    <PhoneCall className="w-3.5 h-3.5" /> {t('call112')}
                  </a>
                </div>
              </div>
            </div>
          </div>

          {/* RIGHT: Offline Queue + Public SOS Tracker + Shelters + Helplines */}
          <div className="lg:col-span-5 space-y-4">
            {pendingPublicSos.length > 0 && (
              <div className="rounded-2xl bg-amber-50 border border-amber-300 p-4 space-y-2.5">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-bold text-amber-950 flex items-center gap-1.5">
                    <Clock className="w-4 h-4 text-amber-700" />
                    Device Offline Queue ({pendingCount} Pending)
                  </h2>
                  {pendingCount > 0 && onlineNow && (
                    <button
                      type="button"
                      onClick={syncPublicQueue}
                      disabled={syncing}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-cyan-600 text-white text-xs font-semibold"
                    >
                      <RefreshCw className={`w-3 h-3 ${syncing ? 'animate-spin' : ''}`} />
                      Sync Now
                    </button>
                  )}
                </div>
                <div className="space-y-2 max-h-44 overflow-y-auto">
                  {pendingPublicSos.map((q) => (
                    <div
                      key={q.clientLocalId}
                      className="p-2.5 rounded-lg bg-white border border-amber-200 text-xs flex items-center justify-between gap-2"
                    >
                      <div>
                        <div className="font-bold text-slate-900">
                          {String(q.payload.category)} — {String(q.payload.address || '')}
                        </div>
                        <div className="text-slate-600 truncate max-w-[230px]">
                          {String(q.payload.description)}
                        </div>
                        {q.trackingCode ? (
                          <div className="text-emerald-700 font-mono font-bold mt-0.5">
                            Delivered Tracking: {q.trackingCode}
                          </div>
                        ) : (
                          <div className="text-amber-700 font-medium mt-0.5">
                            Waiting for signal (Not yet delivered)
                          </div>
                        )}
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                          q.status === 'SYNCED'
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {q.status}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Track SOS by Code */}
            <div className="rounded-2xl bg-white border border-slate-200 shadow-sm p-5 space-y-3">
              <h2 className="text-base font-bold text-slate-950 flex items-center gap-2">
                <Search className="w-4 h-4 text-cyan-600" /> {t('trackYourSos')}
              </h2>
              <form onSubmit={handleTrackSos} className="flex gap-2">
                <input
                  type="text"
                  value={trackCodeInput}
                  onChange={(e) => setTrackCodeInput(e.target.value.toUpperCase())}
                  placeholder="Enter code (e.g. AURA-XXXXXX)"
                  className="flex-1 px-3 py-2 rounded-lg bg-slate-50 border border-slate-300 text-sm font-mono uppercase text-slate-900"
                />
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold"
                >
                  {t('trackBtn')}
                </button>
              </form>

              {trackError && <p className="text-xs text-rose-600 font-medium">{trackError}</p>}

              {trackedSos && (
                <div className="space-y-3 pt-2 border-t border-slate-200">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-sm font-bold text-cyan-700">
                      {trackedSos.trackingCode}
                    </span>
                    <span className="text-xs font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-800">
                      {trackedSos.category}
                    </span>
                  </div>
                  <IncidentProgressStepper status={trackedSos.status} />
                  {trackedSos.assignments.length > 0 && (
                    <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-950">
                      <b>Assigned Unit:</b> {trackedSos.assignments[0].resource?.name} (
                      {trackedSos.assignments[0].status}
                      {trackedSos.assignments[0].estimatedArrivalMinutes
                        ? `, ~${trackedSos.assignments[0].estimatedArrivalMinutes} min est.`
                        : ''}
                      )
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Cached Nearby Safe Shelters & Hospitals */}
            <div className="rounded-2xl bg-white border border-slate-200 shadow-sm p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-bold text-slate-950 flex items-center gap-2">
                  <Hospital className="w-4 h-4 text-rose-600" /> {t('safeShelters')}
                </h2>
                <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-slate-100 text-slate-600">
                  Cached Offline
                </span>
              </div>
              {facilities.length === 0 ? (
                <p className="text-xs text-slate-500">Connect briefly once to cache nearby shelters offline.</p>
              ) : (
                <div className="space-y-2">
                  {facilities.map((fac) => (
                    <div
                      key={fac.id}
                      className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between gap-2 text-xs"
                    >
                      <div>
                        <div className="font-bold text-slate-900">{fac.name}</div>
                        <div className="text-slate-600">
                          {fac.facilityType} • Cap: {fac.capacity} • {fac.status}
                          {fac.distanceKm !== undefined ? ` • ${fac.distanceKm} km away` : ''}
                        </div>
                      </div>
                      <a
                        href={`https://www.openstreetmap.org/directions?from=${sosLat},${sosLng}&to=${fac.latitude},${fac.longitude}`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 px-2 py-1 rounded bg-cyan-50 text-cyan-800 border border-cyan-200 font-semibold shrink-0"
                      >
                        <Navigation className="w-3 h-3" /> Route
                      </a>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Verified Emergency & Mental Health Helplines */}
            <div className="rounded-2xl bg-white border border-slate-200 shadow-sm p-5 space-y-2.5">
              <h2 className="text-sm font-bold text-slate-950 flex items-center gap-2">
                <PhoneCall className="w-4 h-4 text-emerald-600" /> {t('helplinesTitle')}
              </h2>
              <div className="grid grid-cols-1 gap-1.5">
                {helplines.map((h) => (
                  <a
                    key={h.id}
                    href={`tel:${h.number}`}
                    className="flex items-center justify-between p-2 rounded-lg bg-slate-50 hover:bg-emerald-50 border border-slate-200 text-xs transition"
                  >
                    <span className="font-medium text-slate-800">{h.label}</span>
                    <span className="font-mono font-extrabold text-emerald-700 bg-white px-2 py-0.5 rounded border border-emerald-200">
                      {h.number}
                    </span>
                  </a>
                ))}
              </div>
            </div>
          </div>
        </main>
      ) : (
        /* STAFF & REGISTERED USER SIGN-IN */
        <main className="max-w-md mx-auto px-4 py-10">
          <div className="rounded-2xl bg-white border border-slate-200 shadow-lg p-6 space-y-5">
            <div>
              <h1 className="text-xl font-bold text-slate-950">Staff &amp; Registered Account Sign-In</h1>
              <p className="text-xs text-slate-500 mt-0.5">
                Command Operators, Dispatchers, Field Teams, and Registered Citizens.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-slate-100">
              <button
                type="button"
                onClick={() => {
                  setAuthTab('login');
                  setAuthError('');
                }}
                className={`py-2 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 ${
                  authTab === 'login' ? 'bg-white text-slate-950 shadow-sm' : 'text-slate-600'
                }`}
              >
                <LogIn className="w-3.5 h-3.5" /> Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  setAuthTab('register');
                  setAuthError('');
                }}
                className={`py-2 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 ${
                  authTab === 'register' ? 'bg-white text-slate-950 shadow-sm' : 'text-slate-600'
                }`}
              >
                <UserPlus className="w-3.5 h-3.5" /> Register Citizen
              </button>
            </div>

            {authError && (
              <div className="p-3 rounded-lg bg-rose-50 border border-rose-300 text-rose-900 text-xs font-medium">
                {authError}
              </div>
            )}

            <form onSubmit={handleAuthSubmit} className="space-y-3">
              {authTab === 'register' && (
                <>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Full Name"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                  />
                  <input
                    type="text"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="Phone (optional)"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                  />
                </>
              )}

              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Email"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Password"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />

              <button
                type="submit"
                disabled={authSubmitting}
                className="w-full py-2.5 rounded-lg bg-slate-950 hover:bg-slate-800 text-white text-sm font-bold"
              >
                {authSubmitting
                  ? 'Signing In...'
                  : authTab === 'login'
                    ? 'Authenticate & Enter Portal'
                    : 'Create Citizen Account'}
              </button>
            </form>

            {authTab === 'login' && (
              <div className="pt-4 border-t border-slate-200">
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-2">
                  Quick-Fill Seeded Role Accounts
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {DEMO_ACCOUNTS.map((acc) => (
                    <button
                      key={acc.email}
                      type="button"
                      onClick={() => {
                        setEmail(acc.email);
                        setPassword('AuraPass123!');
                      }}
                      className="px-2.5 py-1 rounded-md text-xs font-medium bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-300"
                    >
                      {acc.label}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </main>
      )}
    </div>
  );
}
