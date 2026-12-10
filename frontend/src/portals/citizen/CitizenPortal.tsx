import React, { useCallback, useEffect, useState } from 'react';
import {
  MapPin,
  Upload,
  Wifi,
  WifiOff,
  RefreshCw,
  CheckCircle2,
  Clock,
  MessageSquare,
  HeartHandshake,
  Send,
  Hospital,
  Navigation,
} from 'lucide-react';
import { api } from '../../api/client';
import { useI18n } from '../../i18n/I18nContext';
import { CalmPanicCompanion } from '../../components/CalmPanicCompanion';
import { AttachmentViewer } from '../../components/AttachmentViewer';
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
} from '../../api/offlineQueue';
import type { FacilityRecord, IncidentRecord, RoadSegmentRecord } from '../../types/aura';
import { CityTopologyMap } from '../../components/CityTopologyMap';
import {
  AREA_PRESETS,
  EMERGENCY_TYPES,
  IncidentProgressStepper,
  SITUATION_CHIPS,
  VoiceDictateButton,
} from '../../components/SosHelperWidgets';
import {
  extractLocationFromFileOffline,
  extractLocationFromTextOffline,
  getLastKnownGps,
  saveLastKnownGps,
} from '../../utils/clientLocationExtractor';

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read attachment for offline storage'));
    reader.readAsDataURL(file);
  });
}

export function CitizenPortal({ realtimeTick }: { realtimeTick: number }) {
  const { t, speakText } = useI18n();
  const [calmOpen, setCalmOpen] = useState(false);
  const [followUpNote, setFollowUpNote] = useState('');
  const [incidents, setIncidents] = useState<IncidentRecord[]>([]);
  const [selectedIncident, setSelectedIncident] = useState<IncidentRecord | null>(null);
  const [roads, setRoads] = useState<RoadSegmentRecord[]>([]);
  const [facilities, setFacilities] = useState<FacilityRecord[]>(
    getCachedFacilities<FacilityRecord>()
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Simple, accessible Citizen Form State
  const [category, setCategory] = useState('FLOOD');
  const [severity, setSeverity] = useState<'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL'>('HIGH');
  const [description, setDescription] = useState('');
  const [areaLabel, setAreaLabel] = useState(AREA_PRESETS[0].label);
  const [latitude, setLatitude] = useState(AREA_PRESETS[0].lat);
  const [longitude, setLongitude] = useState(AREA_PRESETS[0].lng);
  const [showAdvancedCoords, setShowAdvancedCoords] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Offline queue state
  const [simOffline, setSimOffline] = useState(getSimulatedOfflineMode());
  const [queue, setQueue] = useState<OfflineQueueItem[]>(getOfflineQueue());
  const [syncing, setSyncing] = useState(false);

  const loadData = useCallback(async () => {
    if (!isAppOnline()) {
      setLoading(false);
      return;
    }
    try {
      const [incList, roadList, facList] = await Promise.all([
        api.listIncidents(),
        api.listRoads(),
        api.listPublicFacilities(latitude, longitude),
      ]);
      setIncidents(incList);
      setRoads(roadList);
      setFacilities(facList);
      saveCachedFacilities(facList);
      if (selectedIncident) {
        const refreshed = await api.getIncident(selectedIncident.id).catch(() => null);
        if (refreshed) setSelectedIncident(refreshed);
      }
    } catch (err) {
      if (!isNetworkFailure(err)) {
        setError(err instanceof Error ? err.message : 'Failed to load citizen data');
      }
    } finally {
      setLoading(false);
    }
  }, [selectedIncident?.id]);

  useEffect(() => {
    loadData();
  }, [loadData, realtimeTick]);

  const handleSyncQueue = useCallback(async () => {
    const pending = getOfflineQueue().filter(
      (item) => item.status === 'PENDING' && item.entityType === 'INCIDENT_REPORT'
    );
    if (pending.length === 0 || !isAppOnline()) return;

    setSyncing(true);
    try {
      const res = await api.syncBatch(
        pending.map((item) => ({
          idempotencyKey: item.idempotencyKey,
          clientLocalId: item.clientLocalId,
          entityType: item.entityType,
          payload: item.payload,
        }))
      );

      const updatedQueue = getOfflineQueue().map((q) => {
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
      saveOfflineQueue(updatedQueue);
      setQueue(updatedQueue);
      setNotice(`Synced ${res.results.filter((r) => r.status === 'SYNCED').length} offline report(s).`);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Offline synchronization failed');
    } finally {
      setSyncing(false);
    }
  }, [loadData]);

  useEffect(() => {
    const onOnline = () => {
      if (!getSimulatedOfflineMode()) {
        handleSyncQueue();
      }
    };
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
  }, [handleSyncQueue]);

  const toggleOfflineMode = () => {
    const next = !simOffline;
    setSimulatedOfflineMode(next);
    setSimOffline(next);
    if (!next && navigator.onLine) {
      handleSyncQueue();
    }
  };

  const handleUseGps = () => {
    if (!navigator.geolocation) {
      const cached = getLastKnownGps();
      if (cached) {
        setLatitude(cached.lat);
        setLongitude(cached.lng);
        setAreaLabel(cached.label);
      } else {
        setError('GPS unavailable; choose an area or click the map.');
      }
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(4));
        const lng = Number(pos.coords.longitude.toFixed(4));
        setLatitude(lat);
        setLongitude(lng);
        setAreaLabel(`🛰️ Satellite GPS (${lat}, ${lng})`);
        saveLastKnownGps(lat, lng, `Cached GPS (${lat}, ${lng})`);
      },
      () => {
        const cached = getLastKnownGps();
        if (cached) {
          setLatitude(cached.lat);
          setLongitude(cached.lng);
          setAreaLabel(cached.label);
        } else {
          setError('Unable to read GPS location; using selected area.');
        }
      },
      { enableHighAccuracy: true, timeout: 7000 }
    );
  };

  const queueOfflineReport = async (effectiveDesc: string, reportedAt: string) => {
    let offlineAttachments: Array<{ fileName: string; mimeType: string; base64Data: string }> = [];
    if (file) {
      const dataUrl = await fileToDataUrl(file);
      offlineAttachments = [
        {
          fileName: file.name,
          mimeType: file.type || 'application/octet-stream',
          base64Data: dataUrl,
        },
      ];
    }

    const queued = enqueueOfflineItem(
      'INCIDENT_REPORT',
      {
        category,
        description: effectiveDesc,
        severity,
        latitude,
        longitude,
        address: areaLabel,
        reportedAt,
        attachments: offlineAttachments,
      },
      'CITIZEN_AUTH'
    );
    setQueue(getOfflineQueue());
    setDescription('');
    setFile(null);
    setNotice(
      `Offline: Saved locally as ${queued.clientLocalId} (Pending Signal — not yet delivered to server).`
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    setSubmitting(true);

    const effectiveDesc = description.trim() || `${category} reported near ${areaLabel}`;
    const reportedAt = new Date().toISOString();

    if (!isAppOnline()) {
      await queueOfflineReport(effectiveDesc, reportedAt);
      setSubmitting(false);
      return;
    }

    try {
      const fd = new FormData();
      fd.append('category', category);
      fd.append('severity', severity);
      fd.append('description', effectiveDesc);
      fd.append('latitude', String(latitude));
      fd.append('longitude', String(longitude));
      fd.append('address', areaLabel);
      fd.append('reportedAt', reportedAt);
      if (file) fd.append('attachments', file);

      const created = await api.createIncident(fd, crypto.randomUUID());
      setDescription('');
      setFile(null);
      setNotice(`Report received! Tracking ID: ${created.trackingCode}`);
      setSelectedIncident(created);
      await loadData();
    } catch (err) {
      if (isNetworkFailure(err)) {
        await queueOfflineReport(effectiveDesc, reportedAt);
      } else {
        setError(err instanceof Error ? err.message : 'Failed to submit incident');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const inspectIncident = async (id: string) => {
    try {
      const full = await api.getIncident(id);
      setSelectedIncident(full);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load incident details');
    }
  };

  const pendingCount = queue.filter((q) => q.status === 'PENDING').length;
  const smsBody = encodeURIComponent(
    `AURA SOS [${category}] at ${areaLabel} (${latitude},${longitude}): ${description || 'Help needed'}`
  );

  return (
    <div className="min-h-screen bg-slate-100 text-slate-900">
      <div className="max-w-7xl mx-auto px-4 py-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-extrabold text-slate-950">{t('citizenPortalTitle')}</h1>
            <p className="text-sm text-slate-600">
              Tap an emergency type, share your location, and track help arriving in real time.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setCalmOpen((c) => !c)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold border transition ${
                calmOpen
                  ? 'bg-teal-700 text-white border-teal-800'
                  : 'bg-teal-50 text-teal-900 border-teal-300 hover:bg-teal-100'
              }`}
            >
              <HeartHandshake className="w-3.5 h-3.5" />
              {calmOpen ? 'Back to Standard Report Form' : t('calmModeBtn')}
            </button>

            <button
              type="button"
              onClick={toggleOfflineMode}
              className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-bold border transition ${
                simOffline
                  ? 'bg-amber-100 text-amber-900 border-amber-400'
                  : 'bg-emerald-100 text-emerald-900 border-emerald-400'
              }`}
            >
              {simOffline ? <WifiOff className="w-3.5 h-3.5" /> : <Wifi className="w-3.5 h-3.5" />}
              {simOffline ? t('offlineLabel') : t('onlineLabel')}
            </button>

            {pendingCount > 0 && !simOffline && (
              <button
                type="button"
                onClick={handleSyncQueue}
                disabled={syncing}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold bg-cyan-600 hover:bg-cyan-700 text-white"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
                Sync {pendingCount} Pending
              </button>
            )}
          </div>
        </div>

        {error && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-300 text-rose-900 text-sm font-medium">
            {error}
          </div>
        )}
        {notice && (
          <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-300 text-emerald-950 text-sm flex items-center gap-2 font-semibold">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{notice}</span>
          </div>
        )}

        {calmOpen && (
          <CalmPanicCompanion
            sosSending={submitting}
            lastTrackingCode={selectedIncident?.trackingCode || null}
            offlineSaved={simOffline && notice ? notice : null}
            onOneTapSos={async (cat, msg) => {
              setSubmitting(true);
              setError('');
              setNotice('');
              const reportedAt = new Date().toISOString();
              if (!isAppOnline()) {
                await queueOfflineReport(`${msg} (${areaLabel})`, reportedAt);
                setSubmitting(false);
                return;
              }
              try {
                const fd = new FormData();
                fd.append('category', cat);
                fd.append('severity', 'CRITICAL');
                fd.append('description', `${msg} (${areaLabel})`);
                fd.append('latitude', String(latitude));
                fd.append('longitude', String(longitude));
                fd.append('address', areaLabel);
                fd.append('reportedAt', reportedAt);
                const created = await api.createIncident(fd, crypto.randomUUID());
                setSelectedIncident(created);
                setNotice(`Assisted SOS submitted! Tracking ID: ${created.trackingCode}`);
                speakText(`Help request sent. Your tracking code is ${created.trackingCode}.`);
                await loadData();
              } catch (err) {
                setError(err instanceof Error ? err.message : 'Failed to send SOS');
              } finally {
                setSubmitting(false);
              }
            }}
          />
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left: Simple Citizen Reporting Card */}
          <div className="lg:col-span-6 space-y-4">
            <form
              onSubmit={handleSubmit}
              className="rounded-2xl border border-slate-200 bg-white shadow-sm p-5 space-y-4"
            >
              <h2 className="text-lg font-bold text-slate-950">Report an Emergency or Issue</h2>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {EMERGENCY_TYPES.map((et) => (
                  <button
                    key={et.id}
                    type="button"
                    onClick={() => setCategory(et.id)}
                    className={`p-2.5 rounded-xl border-2 text-left text-xs font-bold flex items-center gap-2 ${
                      category === et.id
                        ? `${et.color} ring-2 ring-slate-900`
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <span className="text-lg">{et.emoji}</span>
                    <span>{t(et.labelKey)}</span>
                  </button>
                ))}
              </div>

              <div>
                <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                  <label className="text-xs font-bold text-slate-700">What is happening?</label>
                  <VoiceDictateButton
                    onTranscript={(txt) => setDescription((prev) => (prev ? `${prev}. ${txt}` : txt))}
                  />
                </div>
                <div className="flex flex-wrap gap-1.5 mb-2">
                  {SITUATION_CHIPS.map((chip) => (
                    <button
                      key={chip}
                      type="button"
                      onClick={() => setDescription((prev) => (prev ? `${prev}; ${chip}` : chip))}
                      className="px-2.5 py-1 rounded-full text-xs bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-300"
                    >
                      + {chip}
                    </button>
                  ))}
                </div>
                <textarea
                  rows={2}
                  value={description}
                  onChange={(e) => {
                    const val = e.target.value;
                    setDescription(val);
                    const textLoc = extractLocationFromTextOffline(val);
                    if (textLoc) {
                      setLatitude(textLoc.latitude);
                      setLongitude(textLoc.longitude);
                      setAreaLabel(textLoc.address);
                    }
                  }}
                  placeholder="Describe situation or tap a quick phrase above..."
                  className="w-full px-3 py-2 rounded-xl bg-white border border-slate-300 text-sm text-slate-900"
                />
              </div>

              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-700">Location &amp; Urgency</span>
                  <button
                    type="button"
                    onClick={handleUseGps}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-cyan-600 text-white text-xs font-semibold"
                  >
                    <MapPin className="w-3.5 h-3.5" /> Detect GPS
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <select
                    value={AREA_PRESETS.some((x) => x.label === areaLabel) ? areaLabel : '__CUSTOM__'}
                    onChange={(e) => {
                      if (e.target.value === '__CUSTOM__') return;
                      setAreaLabel(e.target.value);
                      const p = AREA_PRESETS.find((x) => x.label === e.target.value);
                      if (p) {
                        setLatitude(p.lat);
                        setLongitude(p.lng);
                      }
                    }}
                    className="px-3 py-2 rounded-lg bg-white border border-slate-300 text-xs text-slate-900"
                  >
                    {!AREA_PRESETS.some((x) => x.label === areaLabel) && (
                      <option value="__CUSTOM__">{areaLabel}</option>
                    )}
                    {AREA_PRESETS.map((a) => (
                      <option key={a.label} value={a.label}>
                        {a.label}
                      </option>
                    ))}
                  </select>
                  <select
                    value={severity}
                    onChange={(e) => setSeverity(e.target.value as 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL')}
                    className="px-3 py-2 rounded-lg bg-white border border-slate-300 text-xs font-semibold text-slate-900"
                  >
                    <option value="CRITICAL">CRITICAL (Life/Safety)</option>
                    <option value="HIGH">HIGH (Urgent)</option>
                    <option value="MEDIUM">MEDIUM</option>
                    <option value="LOW">LOW</option>
                  </select>
                </div>

                <button
                  type="button"
                  onClick={() => setShowAdvancedCoords((s) => !s)}
                  className="text-[11px] font-semibold text-cyan-700 underline"
                >
                  {showAdvancedCoords ? 'Hide exact GPS numbers' : 'Adjust exact GPS coordinates'}
                </button>

                {showAdvancedCoords && (
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="number"
                      step="0.0001"
                      value={latitude}
                      onChange={(e) => setLatitude(Number(e.target.value))}
                      className="px-2.5 py-1.5 rounded bg-white border border-slate-300 text-xs"
                    />
                    <input
                      type="number"
                      step="0.0001"
                      value={longitude}
                      onChange={(e) => setLongitude(Number(e.target.value))}
                      className="px-2.5 py-1.5 rounded bg-white border border-slate-300 text-xs"
                    />
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <label className="flex-1 flex items-center gap-2 px-3 py-2 rounded-xl bg-slate-50 border border-dashed border-slate-400 text-xs font-semibold text-slate-700 cursor-pointer">
                  <Upload className="w-4 h-4 text-cyan-700" />
                  <span className="truncate">{file ? file.name : 'Attach photo / video (auto-reads GPS)'}</span>
                  <input
                    type="file"
                    accept="image/*,video/mp4,video/webm,video/quicktime,application/pdf"
                    className="hidden"
                    onChange={async (e) => {
                      const f = e.target.files?.[0] || null;
                      setFile(f);
                      if (f) {
                        const mediaLoc = await extractLocationFromFileOffline(f);
                        if (mediaLoc) {
                          setLatitude(mediaLoc.latitude);
                          setLongitude(mediaLoc.longitude);
                          setAreaLabel(mediaLoc.address);
                          setNotice(`Auto-extracted GPS from ${f.name}: ${mediaLoc.address}`);
                        }
                      }
                    }}
                  />
                </label>

                <a
                  href={`sms:112?body=${smsBody}`}
                  className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-amber-100 text-amber-950 border border-amber-300 text-xs font-bold"
                >
                  <MessageSquare className="w-3.5 h-3.5" /> SMS Fallback
                </a>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-3 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-sm font-extrabold shadow"
              >
                {submitting
                  ? 'Sending...'
                  : simOffline
                    ? 'Save Offline on Device'
                    : 'Send Report to Command Centre'}
              </button>
            </form>

            <CityTopologyMap
              roads={roads}
              facilities={facilities}
              incidents={incidents}
              selectedCoords={{ lat: latitude, lng: longitude }}
              onSelectCoords={(lat, lng) => {
                setLatitude(lat);
                setLongitude(lng);
              }}
              height={260}
            />
          </div>

          {/* Right: Offline Queue + Friendly Status Stepper Tracker */}
          <div className="lg:col-span-6 space-y-4">
            {queue.length > 0 && (
              <div className="rounded-2xl border border-amber-300 bg-amber-50 p-4 space-y-2">
                <h3 className="text-sm font-bold text-amber-950 flex items-center gap-2">
                  <Clock className="w-4 h-4 text-amber-700" /> Offline Device Queue ({pendingCount} Pending)
                </h3>
                <div className="space-y-2 max-h-44 overflow-y-auto">
                  {queue.map((q) => (
                    <div
                      key={q.clientLocalId}
                      className="p-2.5 rounded-lg bg-white border border-amber-200 flex items-center justify-between gap-2 text-xs"
                    >
                      <div>
                        <div className="font-mono font-bold text-slate-900">{q.clientLocalId}</div>
                        <div className="text-slate-600 truncate max-w-xs">
                          {String(q.payload.category)} — {String(q.payload.description)}
                        </div>
                        {q.trackingCode && (
                          <div className="text-emerald-700 font-mono font-bold mt-0.5">
                            Linked Server Tracking: {q.trackingCode}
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

            <div className="rounded-2xl border border-slate-200 bg-white shadow-sm p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-bold text-slate-950">My Reported Incidents</h2>
                <span className="text-xs font-semibold text-slate-500">{incidents.length} record(s)</span>
              </div>

              {loading ? (
                <p className="text-sm text-slate-500 py-6 text-center">Loading your reports...</p>
              ) : incidents.length === 0 ? (
                <p className="text-sm text-slate-500 py-6 text-center">
                  No reports submitted yet. Use the form on the left to report an emergency.
                </p>
              ) : (
                <div className="space-y-2.5 max-h-64 overflow-y-auto pr-1">
                  {incidents.map((inc) => (
                    <button
                      key={inc.id}
                      type="button"
                      onClick={() => inspectIncident(inc.id)}
                      className={`w-full text-left p-3 rounded-xl border transition ${
                        selectedIncident?.id === inc.id
                          ? 'bg-cyan-50 border-cyan-500'
                          : 'bg-slate-50 border-slate-200 hover:border-slate-300'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-xs font-bold text-cyan-800">{inc.trackingCode}</span>
                        <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-white border border-slate-300 text-slate-800">
                          {inc.status}
                        </span>
                      </div>
                      <p className="text-sm font-bold text-slate-900 mt-1">{inc.title}</p>
                      <p className="text-xs text-slate-600 line-clamp-1 mt-0.5">{inc.description}</p>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {selectedIncident && (
              <div className="rounded-2xl border border-slate-200 bg-white shadow-sm p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <span className="font-mono text-xs font-bold text-cyan-700">
                      {selectedIncident.trackingCode}
                    </span>
                    <h3 className="text-sm font-bold text-slate-950">{selectedIncident.title}</h3>
                  </div>
                </div>

                <IncidentProgressStepper status={selectedIncident.status} />

                <AttachmentViewer attachments={selectedIncident.attachments} />

                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (!followUpNote.trim()) return;
                    try {
                      const updated = await api.addIncidentNote(selectedIncident.id, followUpNote.trim());
                      setSelectedIncident(updated);
                      setFollowUpNote('');
                      setNotice('Follow-up update attached to incident timeline.');
                    } catch (err) {
                      setError(err instanceof Error ? err.message : 'Failed to send follow-up note');
                    }
                  }}
                  className="flex gap-2 pt-1"
                >
                  <input
                    type="text"
                    value={followUpNote}
                    onChange={(e) => setFollowUpNote(e.target.value)}
                    placeholder="Add live follow-up note (e.g., water level update, people count)..."
                    className="flex-1 px-3 py-1.5 rounded-lg bg-slate-50 border border-slate-300 text-xs text-slate-900"
                  />
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-700 text-white text-xs font-semibold"
                  >
                    <Send className="w-3 h-3" /> Send Note
                  </button>
                </form>

                <div className="space-y-1.5 pt-2">
                  {(selectedIncident.statusHistory || []).map((h) => (
                    <div key={h.id} className="text-xs text-slate-700 border-l-2 border-cyan-500 pl-2.5">
                      <b>{h.toStatus}</b>
                      {h.reason ? ` — ${h.reason}` : ''}{' '}
                      <span className="text-slate-400">
                        ({new Date(h.createdAt).toLocaleTimeString()})
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {facilities.length > 0 && (
              <div className="rounded-2xl border border-slate-200 bg-white shadow-sm p-5 space-y-2.5">
                <h3 className="text-sm font-bold text-slate-950 flex items-center gap-2">
                  <Hospital className="w-4 h-4 text-rose-600" /> {t('safeShelters')}
                </h3>
                <div className="space-y-2">
                  {facilities.map((fac) => (
                    <div
                      key={fac.id}
                      className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between text-xs"
                    >
                      <div>
                        <div className="font-bold text-slate-900">{fac.name}</div>
                        <div className="text-slate-600">
                          {fac.facilityType} • Cap: {fac.capacity}
                          {fac.distanceKm !== undefined ? ` • ${fac.distanceKm} km` : ''}
                        </div>
                      </div>
                      <a
                        href={`https://www.openstreetmap.org/directions?from=${latitude},${longitude}&to=${fac.latitude},${fac.longitude}`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 px-2 py-1 rounded bg-cyan-50 text-cyan-800 border border-cyan-200 font-semibold"
                      >
                        <Navigation className="w-3 h-3" /> Directions
                      </a>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
