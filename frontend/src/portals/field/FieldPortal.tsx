import React, { useCallback, useEffect, useState } from 'react';
import { Truck, Navigation, CheckCircle2, XCircle, Wifi, WifiOff, RefreshCw, Bell, ExternalLink } from 'lucide-react';
import { api } from '../../api/client';
import {
  enqueueOfflineItem,
  getOfflineQueue,
  getSimulatedOfflineMode,
  isAppOnline,
  isNetworkFailure,
  saveOfflineQueue,
  setSimulatedOfflineMode,
} from '../../api/offlineQueue';
import type {
  AssignmentRecord,
  FacilityRecord,
  NotificationRecord,
  ResourceRecord,
  RoadSegmentRecord,
} from '../../types/aura';
import { CityTopologyMap } from '../../components/CityTopologyMap';
import { AttachmentViewer } from '../../components/AttachmentViewer';
import { EmptyState, ErrorBanner, LoadingState, SeverityBadge, StatusBadge } from '../../components/ui';

export function FieldPortal({ realtimeTick }: { realtimeTick: number }) {
  const [assignments, setAssignments] = useState<AssignmentRecord[]>([]);
  const [roads, setRoads] = useState<RoadSegmentRecord[]>([]);
  const [facilities, setFacilities] = useState<FacilityRecord[]>([]);
  const [resources, setResources] = useState<ResourceRecord[]>([]);
  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [progressNote, setProgressNote] = useState('');

  // Field Road Observation form
  const [obsRoadId, setObsRoadId] = useState('');
  const [obsClosure, setObsClosure] = useState<'OPEN' | 'PARTIAL' | 'CLOSED'>('CLOSED');

  // Secondary Field Incident Report form
  const [fieldCat, setFieldCat] = useState('ACCIDENT');
  const [fieldDesc, setFieldDesc] = useState('');

  const [simOffline, setSimOffline] = useState(getSimulatedOfflineMode());
  const [queueCount, setQueueCount] = useState(
    getOfflineQueue().filter((q) => q.status === 'PENDING' && q.entityType === 'ASSIGNMENT_UPDATE').length
  );

  const loadData = useCallback(async () => {
    if (!isAppOnline()) {
      setLoading(false);
      return;
    }
    try {
      const [asg, rd, fac, res, notifs] = await Promise.all([
        api.listAssignments(),
        api.listRoads(),
        api.listFacilities(),
        api.listResources(),
        api.listNotifications().catch(() => []),
      ]);
      setAssignments(asg);
      setRoads(rd);
      setFacilities(fac);
      setResources(res);
      setNotifications(notifs);
      if (!obsRoadId && rd.length > 0) {
        const firstPrimary = rd.find((r) => !r.code.endsWith('_REV'));
        if (firstPrimary) setObsRoadId(firstPrimary.id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load field tasks');
    } finally {
      setLoading(false);
    }
  }, [obsRoadId]);

  useEffect(() => {
    loadData();
  }, [loadData, realtimeTick]);

  const syncPendingUpdates = useCallback(async () => {
    const pending = getOfflineQueue().filter(
      (q) => q.status === 'PENDING' && q.entityType === 'ASSIGNMENT_UPDATE'
    );
    if (pending.length === 0 || !isAppOnline()) return;

    try {
      const res = await api.syncBatch(
        pending.map((item) => ({
          idempotencyKey: item.idempotencyKey,
          clientLocalId: item.clientLocalId,
          entityType: item.entityType,
          payload: item.payload,
        }))
      );
      const updated = getOfflineQueue().map((q) => {
        const match = res.results.find((r) => r.clientLocalId === q.clientLocalId);
        return match ? { ...q, status: match.status } : q;
      });
      saveOfflineQueue(updated);
      setQueueCount(
        updated.filter((q) => q.status === 'PENDING' && q.entityType === 'ASSIGNMENT_UPDATE').length
      );
      setNotice(`Synced ${res.results.length} offline field update(s).`);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Field sync failed');
    }
  }, [loadData]);

  const handleAction = async (
    assignmentId: string,
    action: 'ACCEPT' | 'REJECT' | 'EN_ROUTE' | 'ON_SITE' | 'COMPLETE'
  ) => {
    setError('');
    setNotice('');

    if (!isAppOnline()) {
      enqueueOfflineItem(
        'ASSIGNMENT_UPDATE',
        {
          assignmentId,
          action,
          notes: progressNote || `Offline field update: ${action}`,
        },
        'FIELD_AUTH'
      );
      setQueueCount(
        getOfflineQueue().filter((q) => q.status === 'PENDING' && q.entityType === 'ASSIGNMENT_UPDATE').length
      );
      setNotice(`Offline: Queued ${action} update locally (pending sync).`);
      setProgressNote('');
      return;
    }

    try {
      await api.respondToAssignment(assignmentId, action, progressNote || undefined);
      setProgressNote('');
      setNotice(`Assignment updated (${action}) and synced with Command Centre.`);
      await loadData();
    } catch (err) {
      if (isNetworkFailure(err)) {
        enqueueOfflineItem(
          'ASSIGNMENT_UPDATE',
          {
            assignmentId,
            action,
            notes: progressNote || `Offline field update: ${action}`,
          },
          'FIELD_AUTH'
        );
        setQueueCount(
          getOfflineQueue().filter((q) => q.status === 'PENDING' && q.entityType === 'ASSIGNMENT_UPDATE').length
        );
        setNotice(`Connection lost — Queued ${action} update locally (pending sync).`);
        setProgressNote('');
      } else {
        setError(err instanceof Error ? err.message : 'Failed to update assignment');
      }
    }
  };

  const handleRoadObservation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!obsRoadId) return;
    try {
      const updated = await api.updateRoadStatus(obsRoadId, {
        closureStatus: obsClosure,
        condition: obsClosure === 'CLOSED' ? 'FLOODED' : obsClosure === 'PARTIAL' ? 'OBSTRUCTED' : 'GOOD',
        reason: 'Field responder live road observation',
        incidentId: assignments[0]?.incidentId,
      });
      setNotice(`Field road observation published for ${updated.code} (${updated.closureStatus}).`);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to publish road observation');
    }
  };

  const toggleOffline = () => {
    const next = !simOffline;
    setSimulatedOfflineMode(next);
    setSimOffline(next);
    if (!next && navigator.onLine) {
      syncPendingUpdates();
    }
  };

  const activeRouteNodes: string[] = assignments[0]?.routeCalculation
    ? JSON.parse(assignments[0].routeCalculation.pathNodesJson || '[]')
    : [];

  return (
    <div className="max-w-7xl mx-auto px-4 py-6 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-white flex items-center gap-2">
            <Truck className="w-6 h-6 text-cyan-400" /> Field Response Terminal
          </h1>
          <p className="text-sm text-slate-400">
            Receive approved dispatches, inspect routed paths, send progress updates, and report road conditions.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={toggleOffline}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border ${
              simOffline
                ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
            }`}
          >
            {simOffline ? <WifiOff className="w-3.5 h-3.5" /> : <Wifi className="w-3.5 h-3.5" />}
            {simOffline ? 'Offline Mode' : 'Connected'}
          </button>

          {queueCount > 0 && !simOffline && (
            <button
              onClick={syncPendingUpdates}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-cyan-600 text-white text-xs font-semibold"
            >
              <RefreshCw className="w-3.5 h-3.5" /> Sync {queueCount} Pending
            </button>
          )}
        </div>
      </div>

      {error && <ErrorBanner message={error} onDismiss={() => setError('')} />}
      {notice && (
        <div className="p-3 rounded-lg bg-cyan-950/60 border border-cyan-500/40 text-cyan-200 text-xs">
          {notice}
        </div>
      )}

      {loading ? (
        <LoadingState />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-6 space-y-4">
            <h2 className="text-sm font-semibold text-white">My Dispatched Assignments ({assignments.length})</h2>
            {assignments.length === 0 ? (
              <EmptyState
                title="No active assignments"
                subtitle="Approved assignments from Command Centre dispatchers will appear here immediately."
              />
            ) : (
              assignments.map((a) => {
                const pathNodes: string[] = a.routeCalculation
                  ? JSON.parse(a.routeCalculation.pathNodesJson || '[]')
                  : [];
                return (
                  <div key={a.id} className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-xs font-bold text-cyan-300">
                        {a.incident?.trackingCode} — {a.resource?.code}
                      </span>
                      <div className="flex items-center gap-1.5">
                        {a.incident && <SeverityBadge severity={a.incident.severity} />}
                        <StatusBadge status={a.status} />
                      </div>
                    </div>

                    <div>
                      <h3 className="text-sm font-semibold text-white">{a.incident?.title}</h3>
                      <p className="text-xs text-slate-400 mt-0.5">{a.incident?.description}</p>
                      <p className="text-[11px] text-slate-500 mt-1">
                        Location: {a.incident?.latitude.toFixed(4)}, {a.incident?.longitude.toFixed(4)}
                      </p>
                    </div>

                    <div className="p-2.5 rounded-lg bg-slate-950 border border-slate-800 text-xs space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 text-cyan-300 font-semibold">
                          <Navigation className="w-3.5 h-3.5" /> Recommended Route (Est. {a.estimatedArrivalMinutes ?? 'N/A'} min)
                        </div>
                        {a.incident && (
                          <a
                            href={`https://www.openstreetmap.org/?mlat=${a.incident.latitude}&mlon=${a.incident.longitude}#map=15/${a.incident.latitude}/${a.incident.longitude}`}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-[11px] text-emerald-300 hover:underline"
                          >
                            Open Map <ExternalLink className="w-3 h-3" />
                          </a>
                        )}
                      </div>
                      <div className="font-mono text-slate-300">
                        {pathNodes.length > 0 ? pathNodes.join(' → ') : 'No route computed'}
                      </div>
                    </div>

                    <AttachmentViewer attachments={a.incident?.attachments} />

                    <input
                      type="text"
                      value={progressNote}
                      onChange={(e) => setProgressNote(e.target.value)}
                      placeholder="Field status note (e.g., Deployed pumps, water receding)..."
                      className="w-full px-3 py-1.5 rounded bg-slate-950 border border-slate-700 text-xs text-white"
                    />

                    <div className="flex flex-wrap gap-2 text-xs">
                      {a.status === 'APPROVED' && (
                        <>
                          <button
                            onClick={() => handleAction(a.id, 'ACCEPT')}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded bg-emerald-600 hover:bg-emerald-500 text-white font-semibold"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" /> Accept
                          </button>
                          <button
                            onClick={() => handleAction(a.id, 'REJECT')}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded bg-rose-600/20 text-rose-300 border border-rose-500/40"
                          >
                            <XCircle className="w-3.5 h-3.5" /> Reject
                          </button>
                        </>
                      )}
                      {a.status === 'ACCEPTED' && (
                        <button
                          onClick={() => handleAction(a.id, 'EN_ROUTE')}
                          className="px-3 py-1.5 rounded bg-violet-600 hover:bg-violet-500 text-white font-semibold"
                        >
                          Mark En Route
                        </button>
                      )}
                      {['ACCEPTED', 'EN_ROUTE'].includes(a.status) && (
                        <button
                          onClick={() => handleAction(a.id, 'ON_SITE')}
                          className="px-3 py-1.5 rounded bg-cyan-600 hover:bg-cyan-500 text-white font-semibold"
                        >
                          Mark On-Site
                        </button>
                      )}
                      {['ACCEPTED', 'EN_ROUTE', 'ON_SITE'].includes(a.status) && (
                        <button
                          onClick={() => handleAction(a.id, 'COMPLETE')}
                          className="px-3 py-1.5 rounded bg-teal-600 hover:bg-teal-500 text-white font-semibold"
                        >
                          Complete Task
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>

          <div className="lg:col-span-6 space-y-4">
            <CityTopologyMap
              roads={roads}
              facilities={facilities}
              incidents={Array.from(
                new Map(
                  assignments
                    .map((a) => a.incident)
                    .filter((inc): inc is NonNullable<typeof inc> => Boolean(inc))
                    .map((inc) => [inc.id, inc])
                ).values()
              )}
              resources={resources}
              highlightedPathNodes={activeRouteNodes}
              height={300}
            />

            <form
              onSubmit={handleRoadObservation}
              className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 space-y-3"
            >
              <h3 className="text-sm font-semibold text-white">Submit Verified Field Road Observation</h3>
              <p className="text-xs text-slate-400">
                Updates enter the backend validation, Event Graph, Cascade Risk, and Route Recalculation pipeline.
              </p>
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={obsRoadId}
                  onChange={(e) => setObsRoadId(e.target.value)}
                  className="px-2.5 py-1.5 rounded bg-slate-950 border border-slate-700 text-xs text-white"
                >
                  {roads
                    .filter((r) => !r.code.endsWith('_REV'))
                    .map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.code} ({r.closureStatus})
                      </option>
                    ))}
                </select>
                <select
                  value={obsClosure}
                  onChange={(e) => setObsClosure(e.target.value as 'OPEN' | 'PARTIAL' | 'CLOSED')}
                  className="px-2.5 py-1.5 rounded bg-slate-950 border border-slate-700 text-xs text-white"
                >
                  <option value="CLOSED">CLOSED (Blocked)</option>
                  <option value="PARTIAL">PARTIAL (Restricted)</option>
                  <option value="OPEN">OPEN (Cleared)</option>
                </select>
              </div>
              <button
                type="submit"
                className="px-4 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-xs font-semibold"
              >
                Publish Road Condition Update
              </button>
            </form>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!fieldDesc.trim()) return;
                try {
                  const fd = new FormData();
                  fd.append('category', fieldCat);
                  fd.append('severity', 'HIGH');
                  fd.append('description', fieldDesc);
                  fd.append('latitude', '37.7750');
                  fd.append('longitude', '-122.4150');
                  fd.append('source', 'FIELD_APP');
                  const created = await api.createIncident(fd, crypto.randomUUID());
                  setFieldDesc('');
                  setNotice(`Field incident ${created.trackingCode} submitted to Command Centre.`);
                  await loadData();
                } catch (err) {
                  setError(err instanceof Error ? err.message : 'Failed to submit field incident');
                }
              }}
              className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 space-y-3"
            >
              <h3 className="text-sm font-semibold text-white">Report Secondary Field Hazard</h3>
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={fieldCat}
                  onChange={(e) => setFieldCat(e.target.value)}
                  className="px-2.5 py-1.5 rounded bg-slate-950 border border-slate-700 text-xs text-white"
                >
                  {['ACCIDENT', 'FIRE', 'FLOOD', 'MEDICAL', 'ROAD_COLLAPSE', 'CIVIC_INFRASTRUCTURE'].map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  required
                  minLength={5}
                  value={fieldDesc}
                  onChange={(e) => setFieldDesc(e.target.value)}
                  placeholder="Describe field observation..."
                  className="px-2.5 py-1.5 rounded bg-slate-950 border border-slate-700 text-xs text-white"
                />
              </div>
              <button
                type="submit"
                className="px-4 py-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-semibold"
              >
                Submit Field Incident
              </button>
            </form>

            {notifications.length > 0 && (
              <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 space-y-2">
                <h3 className="text-sm font-semibold text-white flex items-center gap-2">
                  <Bell className="w-4 h-4 text-amber-400" /> Field Dispatch Alerts ({notifications.filter((n) => n.status === 'UNREAD').length} unread)
                </h3>
                <div className="space-y-1.5 max-h-40 overflow-y-auto text-xs">
                  {notifications.slice(0, 6).map((n) => (
                    <div
                      key={n.id}
                      className="p-2 rounded bg-slate-950 border border-slate-800 flex items-center justify-between gap-2"
                    >
                      <div>
                        <div className="font-semibold text-slate-200">{n.title}</div>
                        <div className="text-slate-400">{n.message}</div>
                      </div>
                      {n.status === 'UNREAD' && (
                        <button
                          type="button"
                          onClick={async () => {
                            await api.markNotificationRead(n.id);
                            await loadData();
                          }}
                          className="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-cyan-300 text-[11px] shrink-0"
                        >
                          Mark Read
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
