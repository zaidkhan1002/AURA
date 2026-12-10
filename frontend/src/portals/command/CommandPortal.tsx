import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Brain,
  GitBranch,
  Navigation,
  ShieldCheck,
  Truck,
  FlaskConical,
  FileText,
  RefreshCw,
  Bell,
  Database,
  UserPlus,
  Download,
  Search,
} from 'lucide-react';
import { api } from '../../api/client';
import type {
  AssignmentRecord,
  AuditLogRecord,
  EventGraphEdgeRecord,
  EventGraphNodeRecord,
  FacilityRecord,
  IncidentRecord,
  IncidentRelationRecord,
  IncidentStatus,
  NotificationRecord,
  ResourceRecord,
  RiskAssessmentRecord,
  RoadSegmentRecord,
  SimulationScenarioRecord,
  StorageDiagnostics,
  UserRole,
} from '../../types/aura';
import { CityTopologyMap } from '../../components/CityTopologyMap';
import { EventGraphViewer } from '../../components/EventGraphViewer';
import { AttachmentViewer } from '../../components/AttachmentViewer';
import { EmptyState, ErrorBanner, LoadingState, SeverityBadge, StatusBadge } from '../../components/ui';

type CommandTab = 'triage' | 'graph' | 'routing' | 'allocation' | 'simulation' | 'assistant' | 'users' | 'audit';

export function CommandPortal({ realtimeTick }: { realtimeTick: number }) {
  const [tab, setTab] = useState<CommandTab>('triage');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Shared Operational State from Backend
  const [incidents, setIncidents] = useState<IncidentRecord[]>([]);
  const [selectedIncident, setSelectedIncident] = useState<IncidentRecord | null>(null);
  const [duplicates, setDuplicates] = useState<IncidentRelationRecord[]>([]);
  const [entityChain, setEntityChain] = useState<{ chains: string[][] } | null>(null);

  const [graphNodes, setGraphNodes] = useState<EventGraphNodeRecord[]>([]);
  const [graphEdges, setGraphEdges] = useState<EventGraphEdgeRecord[]>([]);
  const [risks, setRisks] = useState<RiskAssessmentRecord[]>([]);
  const [roads, setRoads] = useState<RoadSegmentRecord[]>([]);
  const [facilities, setFacilities] = useState<FacilityRecord[]>([]);
  const [resources, setResources] = useState<ResourceRecord[]>([]);
  const [assignments, setAssignments] = useState<AssignmentRecord[]>([]);
  const [simulations, setSimulations] = useState<SimulationScenarioRecord[]>([]);
  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogRecord[]>([]);
  const [recentRoutes, setRecentRoutes] = useState<Awaited<ReturnType<typeof api.listRoutes>>>([]);
  const [usersList, setUsersList] = useState<Awaited<ReturnType<typeof api.listUsers>>>([]);

  // Interactive Routing State
  const [routeStart, setRouteStart] = useState('N1');
  const [routeEnd, setRouteEnd] = useState('N6');
  const [routeAlgo, setRouteAlgo] = useState<'BFS' | 'DFS' | 'DIJKSTRA' | 'ASTAR'>('ASTAR');
  const [routeOutput, setRouteOutput] = useState<Awaited<ReturnType<typeof api.calculateRoute>> | null>(null);

  // Simulation Form State
  const [simName, setSimName] = useState('Riverfront Arterial Flood Scenario');
  const [simRoadCode, setSimRoadCode] = useState('ROAD_104');
  const [simResourceCode, setSimResourceCode] = useState('');

  // Transition Note
  const [transitionReason, setTransitionReason] = useState('');

  // Assistant & Matrix State
  const [assistantQ, setAssistantQ] = useState('What are the highest-priority active incidents and blocked roads?');
  const [assistantResp, setAssistantResp] = useState<Awaited<ReturnType<typeof api.queryAssistant>> | null>(null);
  const [matrixData, setMatrixData] = useState<Awaited<ReturnType<typeof api.getFloydWarshallMatrix>> | null>(null);

  // Filters, Notifications, Notes & Admin Controls
  const [incSearch, setIncSearch] = useState('');
  const [incCatFilter, setIncCatFilter] = useState('ALL');
  const [incStatusFilter, setIncStatusFilter] = useState('ALL');
  const [showAlertsPanel, setShowAlertsPanel] = useState(false);
  const [operatorNote, setOperatorNote] = useState('');
  const [storageInfo, setStorageInfo] = useState<StorageDiagnostics | null>(null);
  const [newUserName, setNewUserName] = useState('');
  const [newUserEmail, setNewUserEmail] = useState('');
  const [newUserPassword, setNewUserPassword] = useState('AuraPass123!');
  const [newUserRole, setNewUserRole] = useState<UserRole>('FIELD_RESPONDER');
  const [newUserUnitCode, setNewUserUnitCode] = useState('');

  const loadAll = useCallback(async () => {
    try {
      const [inc, graph, rsk, rd, fac, res, asg, sim, notifs, aud, routes, usrs, stor] = await Promise.all([
        api.listIncidents(),
        api.getGraph(),
        api.listRisks(),
        api.listRoads(),
        api.listFacilities(),
        api.listResources(),
        api.listAssignments(),
        api.listSimulations(),
        api.listNotifications(),
        api.listAudit(),
        api.listRoutes(),
        api.listUsers().catch(() => []),
        api.getStorageInfo().catch(() => null),
      ]);

      setIncidents(inc);
      setGraphNodes(graph.nodes);
      setGraphEdges(graph.edges);
      setRisks(rsk);
      setRoads(rd);
      setFacilities(fac);
      setResources(res);
      setAssignments(asg);
      setSimulations(sim);
      setNotifications(notifs);
      setAuditLogs(aud);
      setRecentRoutes(routes);
      setUsersList(usrs);
      setStorageInfo(stor);

      const targetId = selectedIncident?.id || inc[0]?.id;
      if (targetId) {
        const [full, dups, chain] = await Promise.all([
          api.getIncident(targetId),
          api.getDuplicates(targetId),
          api.getEntityChain(targetId),
        ]);
        setSelectedIncident(full);
        setDuplicates(dups);
        setEntityChain(chain);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load command centre state');
    } finally {
      setLoading(false);
    }
  }, [selectedIncident?.id]);

  useEffect(() => {
    loadAll();
  }, [loadAll, realtimeTick]);

  const selectIncident = async (id: string) => {
    try {
      const [full, dups, chain] = await Promise.all([
        api.getIncident(id),
        api.getDuplicates(id),
        api.getEntityChain(id),
      ]);
      setSelectedIncident(full);
      setDuplicates(dups);
      setEntityChain(chain);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to inspect incident');
    }
  };

  const handleTransition = async (status: IncidentStatus) => {
    if (!selectedIncident) return;
    setError('');
    try {
      const updated = await api.transitionIncident(selectedIncident.id, {
        status,
        reason: transitionReason || `Operator transitioned to ${status}`,
      });
      setSelectedIncident(updated);
      setTransitionReason('');
      setNotice(`Incident ${updated.trackingCode} transitioned to ${status}.`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Transition failed');
    }
  };

  const handleRunAI = async () => {
    if (!selectedIncident) return;
    setError('');
    try {
      await api.analyzeIncident(selectedIncident.id);
      setNotice(`AI analysis & duplicate scan completed for ${selectedIncident.trackingCode}.`);
      await selectIncident(selectedIncident.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'AI analysis failed');
    }
  };

  const handleReviewRelation = async (
    targetIncidentId: string,
    reviewStatus: 'CONFIRMED' | 'REJECTED'
  ) => {
    if (!selectedIncident) return;
    try {
      await api.reviewRelation(selectedIncident.id, {
        targetIncidentId,
        relationType: reviewStatus === 'CONFIRMED' ? 'CONFIRMED_DUPLICATE' : 'RELATED_PROXIMITY',
        reviewStatus,
      });
      setNotice(`Relation marked ${reviewStatus}.`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update relation');
    }
  };

  const handleRoadToggle = async (road: RoadSegmentRecord, closureStatus: 'OPEN' | 'PARTIAL' | 'CLOSED') => {
    try {
      await api.updateRoadStatus(road.id, {
        closureStatus,
        condition: closureStatus === 'CLOSED' ? 'FLOODED' : closureStatus === 'PARTIAL' ? 'OBSTRUCTED' : 'GOOD',
        reason: `Command operator marked ${road.code} as ${closureStatus}`,
        incidentId: selectedIncident?.id,
      });
      setNotice(`Road ${road.code} marked ${closureStatus}; graph, risks, and active routes recalculated.`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update road status');
    }
  };

  const handleCalculateRoute = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await api.calculateRoute({
        startNodeCode: routeStart,
        endNodeCode: routeEnd,
        algorithm: routeAlgo,
        includeAlternatives: true,
      });
      setRouteOutput(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Route calculation failed');
    }
  };

  const handleRecommendResources = async () => {
    if (!selectedIncident) return;
    try {
      const res = await api.recommendAssignments(selectedIncident.id);
      if (res.shortage) {
        setError(`Resource shortage: ${res.reason}`);
      } else {
        setNotice(`Generated ${res.recommendations.length} ranked resource recommendation(s).`);
      }
      await loadAll();
      setTab('allocation');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to generate recommendations');
    }
  };

  const handleApproveAssignment = async (id: string) => {
    try {
      await api.approveAssignment(id, 'Approved from Command Centre');
      setNotice('Assignment approved and dispatched to Field Response App.');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to approve assignment');
    }
  };

  const handleRejectAssignment = async (id: string) => {
    try {
      await api.rejectAssignment(id, 'Rejected by dispatcher');
      setNotice('Assignment recommendation rejected.');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to reject assignment');
    }
  };

  const handleRunSimulation = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const events: Array<{
        type: 'ROAD_CLOSURE' | 'FLOOD_INCIDENT' | 'RESOURCE_UNAVAILABLE';
        roadCode?: string;
        resourceCode?: string;
        severity?: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
      }> = [{ type: 'FLOOD_INCIDENT', roadCode: simRoadCode, severity: 'HIGH' }];

      if (simResourceCode) {
        events.push({ type: 'RESOURCE_UNAVAILABLE', resourceCode: simResourceCode });
      }

      await api.runSimulation({
        name: simName,
        description: `Simulated flood on ${simRoadCode} (isolated from live operational records)`,
        hypotheticalEvents: events,
      });
      setNotice('Isolated simulation completed. Live operational tables untouched.');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Simulation failed');
    }
  };

  const latestAnalysis = selectedIncident?.analyses?.[0];
  const parsedEntities = latestAnalysis
    ? (() => {
        try {
          return JSON.parse(latestAnalysis.extractedEntitiesJson);
        } catch {
          return {};
        }
      })()
    : {};

  const unreadNotifs = notifications.filter((n) => n.status === 'UNREAD').length;

  return (
    <div className="max-w-7xl mx-auto px-4 py-5 space-y-5">
      {/* Header + KPIs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-white">AURA Command Centre</h1>
          <p className="text-xs text-slate-400">
            Unified Operational Intelligence — Triage, AI, Event Graph, Cascade Risks, Routing, Dispatch &amp; Simulation
          </p>
        </div>

        <button
          onClick={loadAll}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200 border border-slate-700"
        >
          <RefreshCw className="w-3.5 h-3.5" /> Refresh State
        </button>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <div className="p-3 rounded-xl bg-slate-900/70 border border-slate-800">
          <div className="text-[11px] text-slate-400">Incidents</div>
          <div className="text-xl font-bold text-white">{incidents.length}</div>
        </div>
        <div className="p-3 rounded-xl bg-slate-900/70 border border-slate-800">
          <div className="text-[11px] text-slate-400">Closed Roads</div>
          <div className="text-xl font-bold text-rose-400">
            {roads.filter((r) => !r.code.endsWith('_REV') && r.closureStatus === 'CLOSED').length}
          </div>
        </div>
        <div className="p-3 rounded-xl bg-slate-900/70 border border-slate-800">
          <div className="text-[11px] text-slate-400">Active Risks</div>
          <div className="text-xl font-bold text-amber-400">{risks.length}</div>
        </div>
        <div className="p-3 rounded-xl bg-slate-900/70 border border-slate-800">
          <div className="text-[11px] text-slate-400">Available Units</div>
          <div className="text-xl font-bold text-emerald-400">
            {resources.filter((r) => r.status === 'AVAILABLE').length}/{resources.length}
          </div>
        </div>
        <div className="p-3 rounded-xl bg-slate-900/70 border border-slate-800">
          <div className="text-[11px] text-slate-400">Assignments</div>
          <div className="text-xl font-bold text-cyan-400">{assignments.length}</div>
        </div>
        <button
          onClick={() => setShowAlertsPanel((s) => !s)}
          className="p-3 rounded-xl bg-slate-900/70 border border-slate-800 hover:border-indigo-500/50 text-left transition"
        >
          <div className="text-[11px] text-slate-400 flex items-center justify-between">
            <span>Unread Alerts</span>
            <Bell className="w-3.5 h-3.5 text-indigo-400" />
          </div>
          <div className="text-xl font-bold text-indigo-400">{unreadNotifs}</div>
        </button>
      </div>

      {showAlertsPanel && (
        <div className="rounded-xl border border-indigo-500/40 bg-slate-900/80 p-4 space-y-2.5">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-white flex items-center gap-2">
              <Bell className="w-4 h-4 text-indigo-400" /> Live Command &amp; System Alerts ({notifications.length})
            </h3>
            <button
              onClick={() => setShowAlertsPanel(false)}
              className="text-xs text-slate-400 hover:text-white"
            >
              Close
            </button>
          </div>
          {notifications.length === 0 ? (
            <p className="text-xs text-slate-500">No notifications recorded.</p>
          ) : (
            <div className="space-y-1.5 max-h-48 overflow-y-auto text-xs">
              {notifications.slice(0, 15).map((n) => (
                <div
                  key={n.id}
                  className="p-2.5 rounded-lg bg-slate-950 border border-slate-800 flex items-center justify-between gap-2"
                >
                  <div>
                    <div className="font-semibold text-slate-200">{n.title}</div>
                    <div className="text-slate-400">{n.message}</div>
                  </div>
                  {n.status === 'UNREAD' ? (
                    <button
                      onClick={async () => {
                        try {
                          await api.markNotificationRead(n.id);
                          await loadAll();
                        } catch (err) {
                          setError(err instanceof Error ? err.message : 'Failed to mark alert read');
                        }
                      }}
                      className="px-2 py-1 rounded bg-indigo-600 hover:bg-indigo-500 text-white text-[11px] shrink-0"
                    >
                      Mark Read
                    </button>
                  ) : (
                    <span className="text-[11px] text-slate-500 shrink-0">READ</span>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {error && <ErrorBanner message={error} onDismiss={() => setError('')} />}
      {notice && (
        <div className="p-3 rounded-lg bg-emerald-950/50 border border-emerald-500/40 text-emerald-200 text-xs">
          {notice}
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="flex flex-wrap gap-1.5 border-b border-slate-800 pb-2">
        {(
          [
            ['triage', 'Triage & AI', <ShieldCheck className="w-3.5 h-3.5" />],
            ['graph', 'Event Graph & Risks', <GitBranch className="w-3.5 h-3.5" />],
            ['routing', 'Roads & Routing', <Navigation className="w-3.5 h-3.5" />],
            ['allocation', 'Resource Dispatch', <Truck className="w-3.5 h-3.5" />],
            ['simulation', 'Disaster Simulation', <FlaskConical className="w-3.5 h-3.5" />],
            ['assistant', 'AURA Assistant', <Brain className="w-3.5 h-3.5" />],
            ['users', 'Users & Roles', <ShieldCheck className="w-3.5 h-3.5" />],
            ['audit', 'Audit Log', <FileText className="w-3.5 h-3.5" />],
          ] as Array<[CommandTab, string, React.ReactNode]>
        ).map(([id, label, icon]) => (
          <button
            key={id}
            onClick={() => setTab(id)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition ${
              tab === id
                ? 'bg-cyan-500/20 text-cyan-300 border-cyan-500/40'
                : 'bg-slate-900 text-slate-400 border-slate-800 hover:text-slate-200'
            }`}
          >
            {icon}
            {label}
          </button>
        ))}
      </div>

      {loading ? (
        <LoadingState />
      ) : (
        <>
          {/* TAB 1: TRIAGE, VERIFICATION, AI & DUPLICATES */}
          {tab === 'triage' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              <div className="lg:col-span-5 space-y-3">
                <h2 className="text-sm font-semibold text-slate-200 flex items-center gap-2">
                  <Activity className="w-4 h-4 text-cyan-400" /> Incoming Incident Queue
                </h2>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5">
                  <div className="relative sm:col-span-1">
                    <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-2" />
                    <input
                      type="text"
                      value={incSearch}
                      onChange={(e) => setIncSearch(e.target.value)}
                      placeholder="Search code / text"
                      className="w-full pl-8 pr-2 py-1.5 rounded-lg bg-slate-900 border border-slate-800 text-xs text-white"
                    />
                  </div>
                  <select
                    value={incCatFilter}
                    onChange={(e) => setIncCatFilter(e.target.value)}
                    className="px-2 py-1.5 rounded-lg bg-slate-900 border border-slate-800 text-xs text-slate-200"
                  >
                    <option value="ALL">All Categories</option>
                    {['FLOOD', 'FIRE', 'ACCIDENT', 'MEDICAL', 'ROAD_COLLAPSE', 'POWER_OUTAGE', 'LANDSLIDE', 'CIVIC_INFRASTRUCTURE', 'OTHER'].map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                  <select
                    value={incStatusFilter}
                    onChange={(e) => setIncStatusFilter(e.target.value)}
                    className="px-2 py-1.5 rounded-lg bg-slate-900 border border-slate-800 text-xs text-slate-200"
                  >
                    <option value="ALL">All Statuses</option>
                    {['SUBMITTED', 'UNDER_VERIFICATION', 'VERIFIED', 'ASSIGNED', 'IN_PROGRESS', 'RESOLVED', 'REJECTED', 'REOPENED'].map((s) => (
                      <option key={s} value={s}>{s}</option>
                    ))}
                  </select>
                </div>

                {(() => {
                  const filteredIncidents = incidents.filter((inc) => {
                    if (incCatFilter !== 'ALL' && inc.category !== incCatFilter) return false;
                    if (incStatusFilter !== 'ALL' && inc.status !== incStatusFilter) return false;
                    if (incSearch.trim()) {
                      const q = incSearch.trim().toLowerCase();
                      return (
                        inc.trackingCode.toLowerCase().includes(q) ||
                        inc.title.toLowerCase().includes(q) ||
                        inc.description.toLowerCase().includes(q)
                      );
                    }
                    return true;
                  });
                  return filteredIncidents.length === 0 ? (
                    <EmptyState title="No matching incidents" subtitle="Try clearing filters or wait for incoming Citizen/Field reports." />
                  ) : (
                    <div className="space-y-2 max-h-[560px] overflow-y-auto pr-1">
                      {filteredIncidents.map((inc) => (
                        <button
                          key={inc.id}
                          onClick={() => selectIncident(inc.id)}
                          className={`w-full text-left p-3 rounded-xl border transition ${
                            selectedIncident?.id === inc.id
                              ? 'bg-cyan-950/30 border-cyan-500/50'
                              : 'bg-slate-900/70 border-slate-800 hover:border-slate-700'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono text-xs font-bold text-cyan-300">{inc.trackingCode}</span>
                            <div className="flex items-center gap-1.5">
                              <SeverityBadge severity={inc.severity} />
                              <StatusBadge status={inc.status} />
                            </div>
                          </div>
                          <div className="text-sm font-semibold text-white mt-1">{inc.title}</div>
                          <div className="text-xs text-slate-400 line-clamp-2 mt-0.5">{inc.description}</div>
                          <div className="text-[11px] text-slate-500 mt-1">
                            {inc.category} • {inc.latitude.toFixed(4)}, {inc.longitude.toFixed(4)}
                          </div>
                        </button>
                      ))}
                    </div>
                  );
                })()}
              </div>

              <div className="lg:col-span-7 space-y-4">
                {!selectedIncident ? (
                  <EmptyState title="Select an incident to inspect" />
                ) : (
                  <>
                    {/* User-submitted vs Operator-verified provenance box */}
                    <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <span className="font-mono text-xs text-cyan-400">{selectedIncident.trackingCode}</span>
                          <h3 className="text-base font-bold text-white">{selectedIncident.title}</h3>
                          <p className="text-[11px] font-mono text-slate-500">ID: {selectedIncident.id}</p>
                        </div>
                        <div className="flex items-center gap-2">
                          <SeverityBadge severity={selectedIncident.severity} />
                          <StatusBadge status={selectedIncident.status} />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                        <div className="p-3 rounded-lg bg-slate-950 border border-slate-800">
                          <div className="font-semibold text-sky-300 mb-1">
                            Original User Report (Immutable Provenance)
                          </div>
                          <p className="text-slate-300">
                            {selectedIncident.reports?.[0]?.rawDescription || selectedIncident.description}
                          </p>
                          <div className="text-slate-500 mt-1">
                            Raw Category: {selectedIncident.reports?.[0]?.rawCategory || selectedIncident.category} | Severity:{' '}
                            {selectedIncident.reports?.[0]?.rawSeverity || selectedIncident.severity}
                          </div>
                        </div>

                        <div className="p-3 rounded-lg bg-slate-950 border border-slate-800">
                          <div className="flex items-center justify-between mb-1">
                            <span className="font-semibold text-violet-300 flex items-center gap-1">
                              <Brain className="w-3.5 h-3.5" /> AI Interpretation
                            </span>
                            <button
                              onClick={handleRunAI}
                              className="text-[11px] px-2 py-0.5 rounded bg-violet-500/20 text-violet-300 hover:bg-violet-500/30"
                            >
                              Re-Run AI
                            </button>
                          </div>
                          {latestAnalysis ? (
                            <div className="space-y-1 text-slate-300">
                              <div>
                                Predicted: <b>{latestAnalysis.predictedCategory}</b> / <b>{latestAnalysis.predictedSeverity}</b>{' '}
                                (Confidence: {(latestAnalysis.confidence * 100).toFixed(0)}%)
                              </div>
                              <div className="text-slate-400">{latestAnalysis.summary}</div>
                              {latestAnalysis.needsHumanVerification && (
                                <div className="text-amber-300 font-semibold">
                                  ⚠ Human Verification Required
                                </div>
                              )}
                              {parsedEntities.roadObstructionLikely && (
                                <div className="text-rose-300">🚧 AI flagged possible road obstruction</div>
                              )}
                            </div>
                          ) : (
                            <p className="text-slate-500">No AI analysis recorded yet.</p>
                          )}
                        </div>
                      </div>

                      {/* Attachments & Operator Note */}
                      <AttachmentViewer attachments={selectedIncident.attachments} />

                      {/* State Machine Controls */}
                      <div className="pt-2 border-t border-slate-800 space-y-2">
                        <input
                          type="text"
                          value={transitionReason}
                          onChange={(e) => setTransitionReason(e.target.value)}
                          placeholder="Verification / transition note (recorded in StatusHistory & AuditLog)..."
                          className="w-full px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white"
                        />
                        <div className="flex flex-wrap gap-2">
                          <button
                            onClick={() => handleTransition('UNDER_VERIFICATION')}
                            className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-amber-600/20 text-amber-300 border border-amber-500/40 hover:bg-amber-600/30"
                          >
                            Start Verification
                          </button>
                          <button
                            onClick={() => handleTransition('VERIFIED')}
                            className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white"
                          >
                            Verify Incident
                          </button>
                          <button
                            onClick={handleRecommendResources}
                            className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-cyan-600 hover:bg-cyan-500 text-white"
                          >
                            Recommend Resources
                          </button>
                          <button
                            onClick={() => handleTransition('RESOLVED')}
                            className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-teal-600 hover:bg-teal-500 text-white"
                          >
                            Resolve
                          </button>
                          <button
                            onClick={() => handleTransition('REJECTED')}
                            className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-rose-600/20 text-rose-300 border border-rose-500/40"
                          >
                            Reject
                          </button>
                          <button
                            onClick={() => handleTransition('REOPENED')}
                            className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-orange-600/20 text-orange-300 border border-orange-500/40"
                          >
                            Reopen
                          </button>
                        </div>

                        <div className="flex gap-2 pt-2">
                          <input
                            type="text"
                            value={operatorNote}
                            onChange={(e) => setOperatorNote(e.target.value)}
                            placeholder="Add operator situation update / public feedback note..."
                            className="flex-1 px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white"
                          />
                          <button
                            type="button"
                            onClick={async () => {
                              if (!operatorNote.trim()) return;
                              try {
                                const updated = await api.addIncidentNote(selectedIncident.id, operatorNote.trim());
                                setSelectedIncident(updated);
                                setOperatorNote('');
                                setNotice('Operator note added to incident history.');
                              } catch (err) {
                                setError(err instanceof Error ? err.message : 'Failed to add note');
                              }
                            }}
                            className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-cyan-300 text-xs font-semibold border border-slate-700"
                          >
                            Post Note
                          </button>
                        </div>
                      </div>
                    </div>

                    {/* Duplicate & Related Candidates */}
                    <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 space-y-2">
                      <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                        Duplicate &amp; Related Incident Review ({duplicates.length})
                      </h4>
                      {duplicates.length === 0 ? (
                        <p className="text-xs text-slate-500">No duplicate candidates flagged for this incident.</p>
                      ) : (
                        <div className="space-y-2">
                          {duplicates.map((rel) => {
                            const other =
                              rel.sourceIncidentId === selectedIncident.id ? rel.targetIncident : rel.sourceIncident;
                            const otherId =
                              rel.sourceIncidentId === selectedIncident.id ? rel.targetIncidentId : rel.sourceIncidentId;
                            return (
                              <div
                                key={rel.id}
                                className="p-2.5 rounded-lg bg-slate-950 border border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs"
                              >
                                <div>
                                  <span className="font-mono text-cyan-300">{other?.trackingCode || otherId}</span>{' '}
                                  <span className="text-white font-semibold">{other?.title}</span>
                                  <div className="text-slate-400">
                                    Score: {(rel.similarityScore * 100).toFixed(0)}% • {rel.reason}
                                  </div>
                                </div>
                                <div className="flex items-center gap-1.5">
                                  <StatusBadge status={rel.reviewStatus} />
                                  {rel.reviewStatus === 'PENDING_REVIEW' && (
                                    <>
                                      <button
                                        onClick={() => handleReviewRelation(otherId, 'CONFIRMED')}
                                        className="px-2 py-1 rounded bg-emerald-600 text-white"
                                      >
                                        Confirm Link
                                      </button>
                                      <button
                                        onClick={() => handleReviewRelation(otherId, 'REJECTED')}
                                        className="px-2 py-1 rounded bg-slate-800 text-slate-300"
                                      >
                                        Dismiss
                                      </button>
                                    </>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </>
                )}
              </div>
            </div>
          )}

          {/* TAB 2: DYNAMIC EVENT GRAPH & CASCADE RISK */}
          {tab === 'graph' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              <div className="lg:col-span-6 rounded-xl border border-slate-800 bg-slate-900/70 p-4 space-y-3">
                <h2 className="text-sm font-semibold text-white">
                  Dynamic Event Graph ({graphNodes.length} Nodes, {graphEdges.length} Edges)
                </h2>
                <EventGraphViewer nodes={graphNodes} edges={graphEdges} />
                {entityChain && entityChain.chains.length > 0 && (
                  <div className="p-3 rounded-lg bg-cyan-950/30 border border-cyan-500/30 text-xs space-y-1">
                    <div className="font-semibold text-cyan-300">Selected Entity Relationship Chains:</div>
                    {entityChain.chains.map((chain, i) => (
                      <div key={i} className="font-mono text-slate-200">
                        {chain.join(' ')}
                      </div>
                    ))}
                  </div>
                )}
                <div className="space-y-1.5 max-h-56 overflow-y-auto text-xs">
                  {graphEdges.map((e) => (
                    <div key={e.id} className="p-2 rounded bg-slate-950 border border-slate-800">
                      <span className="text-cyan-300 font-semibold">{e.fromNode?.label}</span>{' '}
                      <span className="px-1.5 py-0.5 rounded bg-slate-800 text-amber-300 font-mono text-[10px]">
                        {e.edgeType}
                      </span>{' '}
                      <span className="text-emerald-300 font-semibold">{e.toNode?.label}</span>
                      {e.evidence && <div className="text-slate-500 mt-0.5">{e.evidence}</div>}
                    </div>
                  ))}
                </div>
              </div>

              <div className="lg:col-span-6 rounded-xl border border-slate-800 bg-slate-900/70 p-4 space-y-3">
                <h2 className="text-sm font-semibold text-white flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-400" /> Cascade Risk Assessments ({risks.length})
                </h2>
                {risks.length === 0 ? (
                  <EmptyState title="No cascade risk alerts" subtitle="Verify an incident or close a road to trigger cascade risk analysis." />
                ) : (
                  <div className="space-y-2.5 max-h-[460px] overflow-y-auto">
                    {risks.map((r) => (
                      <div key={r.id} className="p-3 rounded-lg bg-slate-950 border border-amber-500/30 text-xs space-y-1">
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-amber-300">
                            Risk Score: {r.riskScore}/100 (Confidence {(r.confidence * 100).toFixed(0)}%)
                          </span>
                          <span className="px-2 py-0.5 rounded bg-amber-500/20 text-amber-200 font-mono text-[10px]">
                            {r.isInferred ? 'INFERRED IMPACT' : 'CONFIRMED'}
                          </span>
                        </div>
                        <div className="text-white font-medium">{r.reason}</div>
                        <div className="text-cyan-300">Recommended: {r.recommendedAction}</div>
                        <div className="text-slate-500">
                          Evidence: {(JSON.parse(r.evidenceJson || '[]') as string[]).join(' -> ')}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 3: ROAD NETWORK & ROUTING */}
          {tab === 'routing' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              <div className="lg:col-span-7 space-y-4">
                <CityTopologyMap
                  roads={roads}
                  facilities={facilities}
                  incidents={incidents}
                  resources={resources}
                  highlightedPathNodes={routeOutput?.primary.pathNodes || []}
                  height={350}
                />

                <form
                  onSubmit={handleCalculateRoute}
                  className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 space-y-3"
                >
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-semibold text-white">
                      Routing Engine (Estimated / Simulated Travel Times)
                    </h3>
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    <select
                      value={routeStart}
                      onChange={(e) => setRouteStart(e.target.value)}
                      className="px-2 py-1.5 rounded bg-slate-950 border border-slate-700 text-xs text-white"
                    >
                      {['N1', 'N2', 'N3', 'N4', 'N5', 'N6', 'N7', 'N8'].map((n) => (
                        <option key={n} value={n}>
                          From {n}
                        </option>
                      ))}
                    </select>
                    <select
                      value={routeEnd}
                      onChange={(e) => setRouteEnd(e.target.value)}
                      className="px-2 py-1.5 rounded bg-slate-950 border border-slate-700 text-xs text-white"
                    >
                      {['N1', 'N2', 'N3', 'N4', 'N5', 'N6', 'N7', 'N8'].map((n) => (
                        <option key={n} value={n}>
                          To {n}
                        </option>
                      ))}
                    </select>
                    <select
                      value={routeAlgo}
                      onChange={(e) => setRouteAlgo(e.target.value as 'BFS' | 'DFS' | 'DIJKSTRA' | 'ASTAR')}
                      className="px-2 py-1.5 rounded bg-slate-950 border border-slate-700 text-xs text-white"
                    >
                      <option value="ASTAR">A* (Fastest)</option>
                      <option value="DIJKSTRA">Dijkstra</option>
                      <option value="BFS">BFS</option>
                      <option value="DFS">DFS</option>
                    </select>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="submit"
                      className="px-4 py-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-semibold"
                    >
                      Compute Route &amp; Alternatives
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          const m = await api.getFloydWarshallMatrix();
                          setMatrixData(m);
                        } catch (err) {
                          setError(err instanceof Error ? err.message : 'Failed to compute distance matrix');
                        }
                      }}
                      className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold border border-slate-700"
                    >
                      Floyd-Warshall Matrix
                    </button>
                  </div>

                  {matrixData && (
                    <div className="p-2.5 rounded-lg bg-slate-950 border border-slate-800 overflow-x-auto text-[10px]">
                      <div className="font-semibold text-cyan-300 mb-1">
                        Floyd-Warshall All-Pairs Shortest Travel Time (min est.)
                      </div>
                      <table className="w-full text-center font-mono">
                        <thead>
                          <tr className="text-slate-400">
                            <th className="p-1 text-left">From\To</th>
                            {matrixData.nodes.map((n) => (
                              <th key={n} className="p-1">{n}</th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {matrixData.matrix.map((row) => (
                            <tr key={row.fromNode} className="border-t border-slate-900">
                              <td className="p-1 text-left font-bold text-slate-300">{row.fromNode}</td>
                              {matrixData.nodes.map((col) => {
                                const val = row.distancesMinutes[col];
                                return (
                                  <td key={col} className={`p-1 ${val === null ? 'text-rose-500' : 'text-slate-300'}`}>
                                    {val === null ? '∞' : val}
                                  </td>
                                );
                              })}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}

                  {routeOutput && (
                    <div className="p-3 rounded-lg bg-slate-950 border border-slate-800 text-xs space-y-1">
                      {routeOutput.primary.found ? (
                        <>
                          <div className="text-cyan-300 font-semibold">
                            Primary ({routeOutput.primary.algorithm}): {routeOutput.primary.pathNodes.join(' → ')} (
                            {routeOutput.primary.totalDistanceKm} km • {routeOutput.primary.estimatedMinutes} min est.)
                          </div>
                          {routeOutput.alternatives.map((alt, idx) => (
                            <div key={idx} className="text-slate-400">
                              Alternative {idx + 1}: {alt.pathNodes.join(' → ')} ({alt.totalDistanceKm} km •{' '}
                              {alt.estimatedMinutes} min est.)
                            </div>
                          ))}
                        </>
                      ) : (
                        <div className="text-rose-400 font-semibold">NO_ROUTE_FOUND between {routeStart} and {routeEnd}</div>
                      )}
                    </div>
                  )}
                </form>

                {recentRoutes.length > 0 && (
                  <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 space-y-2">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                      Persisted Route Calculations ({recentRoutes.length})
                    </h3>
                    <div className="space-y-1.5 max-h-40 overflow-y-auto text-xs">
                      {recentRoutes.slice(0, 10).map((rt) => {
                        const nodes = JSON.parse(rt.pathNodesJson || '[]') as string[];
                        return (
                          <div key={rt.id} className="flex items-center justify-between gap-2 p-2 rounded bg-slate-950 border border-slate-800">
                            <span className="font-mono text-slate-300">
                              [{rt.algorithm}] {nodes.length > 0 ? nodes.join(' → ') : `${rt.startNodeCode} → ${rt.endNodeCode}`}
                            </span>
                            <span className="text-slate-400 shrink-0">
                              {rt.estimatedMinutes}m • <StatusBadge status={rt.status} />
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              <div className="lg:col-span-5 rounded-xl border border-slate-800 bg-slate-900/70 p-4 space-y-2.5">
                <h3 className="text-sm font-semibold text-white">Road Segments &amp; Closures</h3>
                <div className="space-y-2 max-h-[480px] overflow-y-auto">
                  {roads
                    .filter((r) => !r.code.endsWith('_REV'))
                    .map((r) => (
                      <div key={r.id} className="p-2.5 rounded-lg bg-slate-950 border border-slate-800 text-xs space-y-1.5">
                        <div className="flex items-center justify-between">
                          <span className="font-mono font-bold text-white">
                            {r.code} ({r.fromNodeCode}↔{r.toNodeCode})
                          </span>
                          <StatusBadge status={r.closureStatus} />
                        </div>
                        <div className="text-slate-400">
                          {r.name} • {r.distanceKm} km • {r.condition} • Traffic Load: {r.trafficFactor}x
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {(['OPEN', 'PARTIAL', 'CLOSED'] as const).map((st) => (
                            <button
                              key={st}
                              onClick={() => handleRoadToggle(r, st)}
                              className={`px-2 py-0.5 rounded border text-[11px] ${
                                r.closureStatus === st
                                  ? 'bg-cyan-500/20 border-cyan-500 text-cyan-300'
                                  : 'bg-slate-900 border-slate-700 text-slate-400 hover:text-white'
                              }`}
                            >
                              {st}
                            </button>
                          ))}
                          {([1.0, 2.0, 3.5] as const).map((tf) => (
                            <button
                              key={tf}
                              onClick={async () => {
                                try {
                                  await api.applyTrafficLoad([{ roadId: r.id, trafficFactor: tf }]);
                                  setNotice(`Road ${r.code} traffic load set to ${tf}x (routes updated).`);
                                  await loadAll();
                                } catch (err) {
                                  setError(err instanceof Error ? err.message : 'Failed to apply traffic load');
                                }
                              }}
                              className={`px-1.5 py-0.5 rounded border text-[10px] ${
                                r.trafficFactor === tf
                                  ? 'bg-amber-500/20 border-amber-500 text-amber-300'
                                  : 'bg-slate-900 border-slate-800 text-slate-500 hover:text-white'
                              }`}
                            >
                              {tf}x
                            </button>
                          ))}
                        </div>
                      </div>
                    ))}
                </div>
              </div>
            </div>
          )}

          {/* TAB 4: RESOURCE ALLOCATION & DISPATCH */}
          {tab === 'allocation' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              <div className="lg:col-span-5 rounded-xl border border-slate-800 bg-slate-900/70 p-4 space-y-3">
                <h2 className="text-sm font-semibold text-white">Emergency Fleet &amp; Resources</h2>
                <div className="space-y-2">
                  {resources.map((res) => (
                    <div key={res.id} className="p-3 rounded-lg bg-slate-950 border border-slate-800 text-xs space-y-1">
                      <div className="flex items-center justify-between">
                        <span className="font-mono font-bold text-cyan-300">{res.code}</span>
                        <StatusBadge status={res.status} />
                      </div>
                      <div className="font-semibold text-white">{res.name}</div>
                      <div className="text-slate-400">
                        Node: {res.nearestNode} • Capabilities: {(JSON.parse(res.capabilitiesJson || '[]') as string[]).join(', ')}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="lg:col-span-7 rounded-xl border border-slate-800 bg-slate-900/70 p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-semibold text-white">Dispatch Recommendations &amp; Active Assignments</h2>
                  {selectedIncident && (
                    <button
                      onClick={handleRecommendResources}
                      className="px-3 py-1 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-semibold"
                    >
                      Recommend for {selectedIncident.trackingCode}
                    </button>
                  )}
                </div>
                {assignments.length === 0 ? (
                  <EmptyState title="No assignments yet" subtitle="Verify an incident and click Recommend Resources." />
                ) : (
                  <div className="space-y-2.5 max-h-[460px] overflow-y-auto">
                    {assignments.map((a) => (
                      <div key={a.id} className="p-3 rounded-lg bg-slate-950 border border-slate-800 text-xs space-y-1.5">
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-white">
                            {a.resource?.name} → {a.incident?.trackingCode}
                          </span>
                          <StatusBadge status={a.status} />
                        </div>
                        <div className="text-slate-400">
                          Priority Score: {a.priorityScore} • Est. ETA: {a.estimatedArrivalMinutes ?? 'N/A'} min
                        </div>
                        {a.notes && <div className="text-slate-400">{a.notes}</div>}
                        {a.status === 'RECOMMENDED' && (
                          <div className="flex gap-2 pt-1">
                            <button
                              onClick={() => handleApproveAssignment(a.id)}
                              className="px-3 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white font-semibold"
                            >
                              Approve &amp; Dispatch
                            </button>
                            <button
                              onClick={() => handleRejectAssignment(a.id)}
                              className="px-3 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300"
                            >
                              Reject
                            </button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 5: ISOLATED DISASTER SIMULATION */}
          {tab === 'simulation' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              <form
                onSubmit={handleRunSimulation}
                className="lg:col-span-5 rounded-xl border border-indigo-500/30 bg-indigo-950/20 p-4 space-y-3"
              >
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-semibold text-indigo-200">
                    Disaster Simulation Sandbox [SIMULATED]
                  </h2>
                </div>
                <p className="text-xs text-slate-400">
                  Runs in isolated snapshot memory using live graph, routing, and allocation logic without altering live operational data.
                </p>
                <div>
                  <label className="block text-xs text-slate-300 mb-1">Scenario Name</label>
                  <input
                    type="text"
                    required
                    value={simName}
                    onChange={(e) => setSimName(e.target.value)}
                    className="w-full px-3 py-1.5 rounded bg-slate-950 border border-slate-700 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-300 mb-1">Simulated Flood / Closure Road</label>
                  <select
                    value={simRoadCode}
                    onChange={(e) => setSimRoadCode(e.target.value)}
                    className="w-full px-3 py-1.5 rounded bg-slate-950 border border-slate-700 text-xs text-white"
                  >
                    {roads
                      .filter((r) => !r.code.endsWith('_REV'))
                      .map((r) => (
                        <option key={r.code} value={r.code}>
                          {r.code} — {r.name}
                        </option>
                      ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-slate-300 mb-1">Optional Offline Resource</label>
                  <select
                    value={simResourceCode}
                    onChange={(e) => setSimResourceCode(e.target.value)}
                    className="w-full px-3 py-1.5 rounded bg-slate-950 border border-slate-700 text-xs text-white"
                  >
                    <option value="">None (All operational units available)</option>
                    {resources.map((res) => (
                      <option key={res.code} value={res.code}>
                        {res.code} — {res.name}
                      </option>
                    ))}
                  </select>
                </div>
                <button
                  type="submit"
                  className="w-full py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold"
                >
                  Run Isolated Simulation
                </button>
              </form>

              <div className="lg:col-span-7 space-y-3">
                {simulations.length === 0 ? (
                  <EmptyState title="No simulation scenarios yet" subtitle="Run a hypothetical scenario on the left to compare baseline vs simulated outcomes." />
                ) : (
                  simulations.map((s) => {
                    const res = s.results[0];
                    const routes = res ? (JSON.parse(res.routeChangesJson || '[]') as Array<{
                      corridor: string;
                      baselinePath: string[];
                      baselineMinutes: number;
                      simulatedPath: string[];
                      simulatedMinutes: number;
                      delayMinutes: number | null;
                    }>) : [];
                    const simMetrics = res
                      ? (JSON.parse(res.simulatedMetricsJson || '{}') as {
                          cascadeRiskCount?: number;
                          topCascadeRisks?: Array<{ targetLabel: string; riskScore: number }>;
                          simulatedAllocations?: Array<{
                            targetRoadOrNode: string;
                            recommendedResourceCode: string;
                            priorityScore: number;
                            estimatedMinutes: number;
                          }>;
                        })
                      : {};
                    return (
                      <div key={s.id} className="rounded-xl border border-indigo-500/30 bg-slate-900/70 p-4 text-xs space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-indigo-300">[SIMULATED] {s.name}</span>
                          <div className="flex items-center gap-2">
                            <StatusBadge status={s.status} />
                            {s.status !== 'RESET' && (
                              <button
                                onClick={async () => {
                                  try {
                                    await api.resetSimulation(s.id);
                                    setNotice(`Simulation scenario "${s.name}" reset.`);
                                    await loadAll();
                                  } catch (err) {
                                    setError(err instanceof Error ? err.message : 'Failed to reset simulation');
                                  }
                                }}
                                className="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700"
                              >
                                Reset
                              </button>
                            )}
                          </div>
                        </div>
                        {res && (
                          <>
                            <p className="text-slate-300">{res.summary}</p>
                            <div className="space-y-1">
                              {routes.map((rc, i) => (
                                <div key={i} className="p-2 rounded bg-slate-950 border border-slate-800">
                                  <div className="font-semibold text-white">{rc.corridor}</div>
                                  <div className="text-slate-400">
                                    Baseline: {rc.baselinePath.join(' → ')} ({rc.baselineMinutes} min)
                                  </div>
                                  <div className="text-indigo-300">
                                    Simulated: {rc.simulatedPath.join(' → ')} ({rc.simulatedMinutes} min){' '}
                                    {rc.delayMinutes !== null && rc.delayMinutes > 0 ? `(+${rc.delayMinutes} min delay)` : ''}
                                  </div>
                                </div>
                              ))}
                            </div>
                            {(simMetrics.topCascadeRisks?.length || simMetrics.simulatedAllocations?.length) ? (
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                                {(simMetrics.topCascadeRisks?.length || 0) > 0 && (
                                  <div className="p-2 rounded bg-slate-950 border border-amber-500/20">
                                    <div className="font-semibold text-amber-300 mb-1">
                                      Simulated Cascade Risks ({simMetrics.cascadeRiskCount})
                                    </div>
                                    {simMetrics.topCascadeRisks!.slice(0, 3).map((rk, i) => (
                                      <div key={i} className="text-slate-400">
                                        • {rk.targetLabel} (Score {rk.riskScore})
                                      </div>
                                    ))}
                                  </div>
                                )}
                                {(simMetrics.simulatedAllocations?.length || 0) > 0 && (
                                  <div className="p-2 rounded bg-slate-950 border border-emerald-500/20">
                                    <div className="font-semibold text-emerald-300 mb-1">
                                      Simulated Resource Match
                                    </div>
                                    {simMetrics.simulatedAllocations!.map((al, i) => (
                                      <div key={i} className="text-slate-400">
                                        • {al.recommendedResourceCode} → {al.targetRoadOrNode} ({al.estimatedMinutes}m est.)
                                      </div>
                                    ))}
                                  </div>
                                )}
                              </div>
                            ) : null}
                          </>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          )}

          {/* TAB 6: DATA-GROUNDED AURA INTELLIGENCE ASSISTANT */}
          {tab === 'assistant' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  try {
                    const res = await api.queryAssistant(assistantQ);
                    setAssistantResp(res);
                  } catch (err) {
                    setError(err instanceof Error ? err.message : 'Assistant query failed');
                  }
                }}
                className="lg:col-span-5 rounded-xl border border-slate-800 bg-slate-900/70 p-4 space-y-3"
              >
                <h2 className="text-sm font-semibold text-white flex items-center gap-2">
                  <Brain className="w-4 h-4 text-violet-400" /> AURA Intelligence Assistant
                </h2>
                <p className="text-xs text-slate-400">
                  Answers operational queries using live authorized database records and graph/risk outputs.
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    'What are the highest-priority active incidents?',
                    'Which roads are currently blocked or congested?',
                    'Which hospitals or shelters are at risk?',
                    'Which available units can be dispatched?',
                    'What did the latest simulation show?',
                  ].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setAssistantQ(preset)}
                      className="px-2 py-1 rounded bg-slate-950 hover:bg-slate-800 text-[11px] text-slate-300 border border-slate-800 text-left"
                    >
                      {preset}
                    </button>
                  ))}
                </div>
                <textarea
                  rows={3}
                  required
                  value={assistantQ}
                  onChange={(e) => setAssistantQ(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white"
                />
                <button
                  type="submit"
                  className="w-full py-2 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-xs font-semibold"
                >
                  Query Operational Intelligence
                </button>
              </form>

              <div className="lg:col-span-7 rounded-xl border border-slate-800 bg-slate-900/70 p-4 space-y-3">
                <h3 className="text-sm font-semibold text-white">Grounded Response</h3>
                {!assistantResp ? (
                  <EmptyState
                    title="Ask an operational question"
                    subtitle="Select a preset prompt or type your own question to query live AURA state."
                  />
                ) : (
                  <div className="space-y-3 text-xs">
                    <pre className="whitespace-pre-wrap font-sans p-3 rounded-lg bg-slate-950 border border-slate-800 text-slate-200 leading-relaxed">
                      {assistantResp.answer}
                    </pre>
                    <div className="p-2.5 rounded-lg bg-amber-950/30 border border-amber-500/30 text-amber-200 text-[11px]">
                      {assistantResp.factsVsEstimatesNote}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 7: USERS, ADMIN & DATABASE STORAGE */}
          {tab === 'users' && (
            <div className="space-y-5">
              {/* Database & Docker Storage Diagnostics */}
              {storageInfo && (
                <div className="rounded-xl border border-cyan-500/30 bg-slate-900/70 p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-sm font-semibold text-cyan-300 flex items-center gap-2">
                      <Database className="w-4 h-4" /> Data Storage &amp; Docker Connection Status
                    </h2>
                    <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-cyan-500/15 text-cyan-200 border border-cyan-500/30">
                      {storageInfo.engine}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                    <div className="p-2.5 rounded-lg bg-slate-950 border border-slate-800 space-y-1">
                      <div className="text-slate-400">Active Database Location:</div>
                      <div className="font-mono text-emerald-300 break-all">{storageInfo.location}</div>
                      <div className="text-slate-400 mt-1">Uploaded Evidence Directory:</div>
                      <div className="font-mono text-slate-300 break-all">{storageInfo.uploadDir}</div>
                    </div>
                    <div className="p-2.5 rounded-lg bg-slate-950 border border-slate-800 grid grid-cols-3 gap-2 text-center">
                      <div>
                        <div className="text-slate-500 text-[10px]">Incidents</div>
                        <div className="text-sm font-bold text-white">{storageInfo.counts.incidents}</div>
                      </div>
                      <div>
                        <div className="text-slate-500 text-[10px]">Users</div>
                        <div className="text-sm font-bold text-white">{storageInfo.counts.users}</div>
                      </div>
                      <div>
                        <div className="text-slate-500 text-[10px]">Attachments</div>
                        <div className="text-sm font-bold text-white">{storageInfo.counts.attachments}</div>
                      </div>
                      <div>
                        <div className="text-slate-500 text-[10px]">Roads</div>
                        <div className="text-sm font-bold text-white">{storageInfo.counts.roads}</div>
                      </div>
                      <div>
                        <div className="text-slate-500 text-[10px]">Resources</div>
                        <div className="text-sm font-bold text-white">{storageInfo.counts.resources}</div>
                      </div>
                      <div>
                        <div className="text-slate-500 text-[10px]">Audit Logs</div>
                        <div className="text-sm font-bold text-white">{storageInfo.counts.auditLogs}</div>
                      </div>
                    </div>
                  </div>
                  <p className="text-[11px] text-slate-400">
                    {storageInfo.isDockerPostgres
                      ? 'Connected to Docker / External PostgreSQL & PostGIS.'
                      : 'Currently saving locally to SQLite (backend/prisma/dev.db). To run with Docker PostgreSQL & Redis, start Docker Desktop and run: docker compose up -d --build'}
                  </p>
                </div>
              )}

              {/* Admin Create User Account */}
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  setError('');
                  try {
                    const created = await api.createUser({
                      name: newUserName,
                      email: newUserEmail,
                      password: newUserPassword,
                      role: newUserRole,
                      unitCode: newUserUnitCode || undefined,
                    });
                    setNotice(`Created ${created.role} account for ${created.email}`);
                    setNewUserName('');
                    setNewUserEmail('');
                    setNewUserUnitCode('');
                    await loadAll();
                  } catch (err) {
                    setError(err instanceof Error ? err.message : 'Failed to create user (Admin role required)');
                  }
                }}
                className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 space-y-3"
              >
                <h3 className="text-sm font-semibold text-white flex items-center gap-2">
                  <UserPlus className="w-4 h-4 text-emerald-400" /> Provision User / Responder Account (Admin)
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-5 gap-2 text-xs">
                  <input
                    type="text"
                    required
                    value={newUserName}
                    onChange={(e) => setNewUserName(e.target.value)}
                    placeholder="Full Name"
                    className="px-2.5 py-1.5 rounded bg-slate-950 border border-slate-700 text-white"
                  />
                  <input
                    type="email"
                    required
                    value={newUserEmail}
                    onChange={(e) => setNewUserEmail(e.target.value)}
                    placeholder="Email (e.g. medic5@aura.local)"
                    className="px-2.5 py-1.5 rounded bg-slate-950 border border-slate-700 text-white"
                  />
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={newUserPassword}
                    onChange={(e) => setNewUserPassword(e.target.value)}
                    placeholder="Password"
                    className="px-2.5 py-1.5 rounded bg-slate-950 border border-slate-700 text-white"
                  />
                  <select
                    value={newUserRole}
                    onChange={(e) => setNewUserRole(e.target.value as UserRole)}
                    className="px-2.5 py-1.5 rounded bg-slate-950 border border-slate-700 text-white"
                  >
                    <option value="FIELD_RESPONDER">FIELD_RESPONDER</option>
                    <option value="OPERATOR">OPERATOR</option>
                    <option value="DISPATCHER">DISPATCHER</option>
                    <option value="CITIZEN">CITIZEN</option>
                    <option value="ADMIN">ADMIN</option>
                  </select>
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      value={newUserUnitCode}
                      onChange={(e) => setNewUserUnitCode(e.target.value)}
                      placeholder="Unit Code"
                      className="w-full px-2 py-1.5 rounded bg-slate-950 border border-slate-700 text-white"
                    />
                    <button
                      type="submit"
                      className="px-3 py-1.5 rounded bg-emerald-600 hover:bg-emerald-500 text-white font-semibold shrink-0"
                    >
                      Create
                    </button>
                  </div>
                </div>
              </form>

              <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 overflow-x-auto">
                <h2 className="text-sm font-semibold text-white mb-3">
                  System Users &amp; Role Directory ({usersList.length})
                </h2>
                <table className="w-full text-left text-xs">
                  <thead className="text-slate-400 border-b border-slate-800">
                    <tr>
                      <th className="py-2 pr-3">Name</th>
                      <th className="py-2 pr-3">Email</th>
                      <th className="py-2 pr-3">Role</th>
                      <th className="py-2 pr-3">Unit Code</th>
                      <th className="py-2 pr-3">Status</th>
                      <th className="py-2">Admin Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {usersList.map((u) => (
                      <tr key={u.id} className="text-slate-300">
                        <td className="py-2 pr-3 font-medium text-white">{u.name}</td>
                        <td className="py-2 pr-3 font-mono">{u.email}</td>
                        <td className="py-2 pr-3">
                          <select
                            aria-label={`Role for ${u.email}`}
                            value={u.role}
                            onChange={async (e) => {
                              try {
                                await api.updateUser(u.id, { role: e.target.value as UserRole });
                                setNotice(`Updated ${u.email} role to ${e.target.value}.`);
                                await loadAll();
                              } catch (err) {
                                setError(err instanceof Error ? err.message : 'Role update requires ADMIN');
                              }
                            }}
                            className="px-2 py-0.5 rounded bg-slate-950 text-cyan-300 border border-slate-700 font-mono text-[11px]"
                          >
                            {['CITIZEN', 'OPERATOR', 'DISPATCHER', 'FIELD_RESPONDER', 'ADMIN'].map((r) => (
                              <option key={r} value={r}>{r}</option>
                            ))}
                          </select>
                        </td>
                        <td className="py-2 pr-3 font-mono text-slate-400">{u.unitCode || '—'}</td>
                        <td className="py-2 pr-3">
                          <StatusBadge status={u.status} />
                        </td>
                        <td className="py-2">
                          <button
                            type="button"
                            onClick={async () => {
                              const nextStatus = u.status === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE';
                              try {
                                await api.updateUser(u.id, { status: nextStatus });
                                setNotice(`User ${u.email} set to ${nextStatus}.`);
                                await loadAll();
                              } catch (err) {
                                setError(err instanceof Error ? err.message : 'Status update requires ADMIN');
                              }
                            }}
                            className={`px-2 py-0.5 rounded border text-[11px] font-semibold ${
                              u.status === 'ACTIVE'
                                ? 'bg-rose-950/40 text-rose-300 border-rose-500/40 hover:bg-rose-900/50'
                                : 'bg-emerald-950/40 text-emerald-300 border-emerald-500/40 hover:bg-emerald-900/50'
                            }`}
                          >
                            {u.status === 'ACTIVE' ? 'Suspend' : 'Activate'}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* TAB 8: AUDIT TRAIL */}
          {tab === 'audit' && (
            <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 overflow-x-auto space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-white">System Audit Trail ({auditLogs.length})</h2>
                <button
                  type="button"
                  onClick={() => {
                    const blob = new Blob([JSON.stringify(auditLogs, null, 2)], { type: 'application/json' });
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement('a');
                    a.href = url;
                    a.download = `aura-audit-${new Date().toISOString().slice(0, 10)}.json`;
                    a.click();
                    URL.revokeObjectURL(url);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-cyan-300 text-xs font-semibold border border-slate-700"
                >
                  <Download className="w-3.5 h-3.5" /> Export Audit JSON
                </button>
              </div>
              <table className="w-full text-left text-xs">
                <thead className="text-slate-400 border-b border-slate-800">
                  <tr>
                    <th className="py-2 pr-3">Time</th>
                    <th className="py-2 pr-3">Actor</th>
                    <th className="py-2 pr-3">Action</th>
                    <th className="py-2 pr-3">Entity</th>
                    <th className="py-2">Incident ID</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {auditLogs.map((log) => (
                    <tr key={log.id} className="text-slate-300">
                      <td className="py-2 pr-3 whitespace-nowrap text-slate-500">
                        {new Date(log.createdAt).toLocaleTimeString()}
                      </td>
                      <td className="py-2 pr-3">{log.actor?.name || log.actorRole || 'SYSTEM'}</td>
                      <td className="py-2 pr-3 font-mono text-cyan-300">{log.action}</td>
                      <td className="py-2 pr-3">{log.entityType}</td>
                      <td className="py-2 font-mono text-[11px] text-slate-400">{log.incidentId || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </div>
  );
}
