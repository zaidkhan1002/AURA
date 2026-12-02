import { getPrisma } from '../config/database';
import { AuthPayload } from '../middleware/auth';

export interface AssistantQueryResult {
  question: string;
  answer: string;
  citations: Array<{ type: string; id: string; label: string }>;
  factsVsEstimatesNote: string;
  generatedAt: string;
}

export class AssistantService {
  async answerOperatorQuery(question: string, actor: AuthPayload): Promise<AssistantQueryResult> {
    const prisma = getPrisma();
    const q = question.toLowerCase();

    const [incidents, roads, risks, resources, assignments, simulations] = await Promise.all([
      prisma.incident.findMany({
        orderBy: [{ createdAt: 'desc' }],
        take: 25,
      }),
      prisma.roadSegment.findMany({ orderBy: { code: 'asc' } }),
      prisma.riskAssessment.findMany({
        where: { status: 'ACTIVE' },
        include: { targetNode: true, incident: { select: { trackingCode: true } } },
        orderBy: { riskScore: 'desc' },
        take: 15,
      }),
      prisma.resource.findMany({ orderBy: { code: 'asc' } }),
      prisma.assignment.findMany({
        where: { status: { in: ['RECOMMENDED', 'APPROVED', 'ACCEPTED', 'EN_ROUTE', 'ON_SITE'] } },
        include: { incident: { select: { trackingCode: true } }, resource: { select: { code: true, name: true } } },
        take: 15,
      }),
      prisma.simulationScenario.findMany({
        include: { results: { take: 1, orderBy: { createdAt: 'desc' } } },
        orderBy: { createdAt: 'desc' },
        take: 3,
      }),
    ]);

    const citations: Array<{ type: string; id: string; label: string }> = [];
    const lines: string[] = [];

    const activeIncidents = incidents.filter((i) => !['RESOLVED', 'REJECTED'].includes(i.status));
    const priorityOrder: Record<string, number> = { CRITICAL: 4, HIGH: 3, MEDIUM: 2, LOW: 1 };
    const topIncidents = [...activeIncidents].sort(
      (a, b) => (priorityOrder[b.severity] || 0) - (priorityOrder[a.severity] || 0)
    );

    const closedOrPartialRoads = roads.filter(
      (r) => !r.code.endsWith('_REV') && (r.closureStatus !== 'OPEN' || r.trafficFactor > 1.5)
    );
    const availableUnits = resources.filter((r) => r.status === 'AVAILABLE');
    const hospitalRisks = risks.filter((r) => r.targetEntityType === 'HOSPITAL' || r.targetEntityType === 'SHELTER');

    if (q.includes('road') || q.includes('block') || q.includes('traffic') || q.includes('route')) {
      if (closedOrPartialRoads.length === 0) {
        lines.push('All primary road segments are currently OPEN with normal traffic load.');
      } else {
        lines.push(`Blocked, partial, or congested roads (${closedOrPartialRoads.length}):`);
        for (const r of closedOrPartialRoads) {
          lines.push(`- ${r.code} (${r.name}): ${r.closureStatus}, condition=${r.condition}, traffic=${r.trafficFactor}x`);
          citations.push({ type: 'ROAD_SEGMENT', id: r.id, label: r.code });
        }
      }
    }

    if (q.includes('hospital') || q.includes('shelter') || q.includes('risk') || q.includes('cascade')) {
      if (risks.length === 0) {
        lines.push('No active cascade risk assessments are recorded.');
      } else {
        const subset = hospitalRisks.length > 0 ? hospitalRisks.slice(0, 5) : risks.slice(0, 5);
        lines.push(`Top inferred cascade risk alerts (${risks.length} total active):`);
        for (const rk of subset) {
          lines.push(`- [INFERRED] ${rk.targetNode?.label || rk.targetEntityType}: score ${rk.riskScore}/100 (conf ${(rk.confidence * 100).toFixed(0)}%) — ${rk.recommendedAction}`);
          citations.push({ type: 'RISK_ASSESSMENT', id: rk.id, label: rk.targetEntityType });
        }
      }
    }

    if (q.includes('resource') || q.includes('unit') || q.includes('ambulance') || q.includes('boat') || q.includes('fire') || q.includes('assign')) {
      lines.push(`Available response units (${availableUnits.length}/${resources.length}):`);
      for (const res of availableUnits) {
        lines.push(`- ${res.code} (${res.name}) at node ${res.nearestNode} — capabilities: ${res.capabilitiesJson}`);
        citations.push({ type: 'RESOURCE', id: res.id, label: res.code });
      }
      if (assignments.length > 0) {
        lines.push(`Active/pending assignments (${assignments.length}): ${assignments.map((a) => `${a.resource.code}->${a.incident.trackingCode} (${a.status})`).join(', ')}`);
      }
    }

    if (q.includes('simulat') || q.includes('what-if') || q.includes('what if')) {
      if (simulations.length === 0) {
        lines.push('No simulation scenarios have been executed yet.');
      } else {
        const latest = simulations[0];
        lines.push(`[SIMULATED] Latest scenario "${latest.name}" (${latest.status}): ${latest.results[0]?.summary || 'No result'}`);
        citations.push({ type: 'SIMULATION', id: latest.id, label: latest.name });
      }
    }

    if (lines.length === 0 || q.includes('incident') || q.includes('priority') || q.includes('status') || q.includes('summary')) {
      lines.unshift(
        `Operational Summary (for ${actor.role}): ${activeIncidents.length} active incident(s), ${closedOrPartialRoads.length} disrupted road(s), ${availableUnits.length}/${resources.length} available unit(s), ${risks.length} active inferred risk(s).`
      );
      if (topIncidents.length > 0) {
        lines.push('Highest-priority active incidents:');
        for (const inc of topIncidents.slice(0, 5)) {
          lines.push(`- ${inc.trackingCode} [${inc.severity} / ${inc.status}]: ${inc.title}`);
          citations.push({ type: 'INCIDENT', id: inc.id, label: inc.trackingCode });
        }
      }
    }

    return {
      question,
      answer: lines.join('\n'),
      citations,
      factsVsEstimatesNote:
        'Incident statuses, road closures, and unit statuses reflect verified/stored database records. Risk scores and ETAs are explicitly marked inferred or estimated. No automated dispatch actions are executed by this assistant.',
      generatedAt: new Date().toISOString(),
    };
  }
}

export const assistantService = new AssistantService();
