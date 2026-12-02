import { getPrisma } from '../config/database';
import { domainEventBus } from '../events/domainEventBus';
import { notificationService } from './NotificationService';

export interface GraphNodeLike {
  id: string;
  nodeKey: string;
  nodeType: string;
  entityId: string;
  label: string;
}

export interface GraphEdgeLike {
  fromNodeId: string;
  toNodeId: string;
  edgeType: string;
  confidence: number;
  status: string;
  evidence?: string | null;
  fromNode: GraphNodeLike;
  toNode: GraphNodeLike;
}

export interface ComputedCascadeAssessment {
  targetNodeId: string;
  targetEntityType: string;
  targetEntityId: string;
  targetLabel: string;
  riskScore: number;
  confidence: number;
  isInferred: true;
  reason: string;
  evidenceChain: string[];
  recommendedAction: string;
}

export function severityToFactor(severity?: string | null): number {
  switch ((severity || 'MEDIUM').toUpperCase()) {
    case 'CRITICAL':
      return 0.95;
    case 'HIGH':
      return 0.82;
    case 'MEDIUM':
      return 0.6;
    default:
      return 0.35;
  }
}

export function traverseCascadeInMemory(
  startNode: GraphNodeLike,
  edges: GraphEdgeLike[],
  severityFactor: number,
  sourceConfidence: number
): ComputedCascadeAssessment[] {
  const queue: Array<{
    nodeId: string;
    depth: number;
    evidence: string[];
    pathConfidence: number;
  }> = [
    {
      nodeId: startNode.id,
      depth: 0,
      evidence: [`Trigger: ${startNode.label}`],
      pathConfidence: sourceConfidence,
    },
  ];

  const visited = new Set<string>([startNode.id]);
  const assessments: ComputedCascadeAssessment[] = [];

  while (queue.length > 0) {
    const curr = queue.shift()!;
    if (curr.depth >= 3) continue;

    const outgoing = edges.filter((e) => e.status === 'ACTIVE' && e.fromNodeId === curr.nodeId);
    for (const edge of outgoing) {
      const target = edge.toNode;
      const hopDecay = curr.depth === 0 ? 1.0 : curr.depth === 1 ? 0.85 : 0.7;
      const targetCriticality =
        target.nodeType === 'HOSPITAL'
          ? 1.0
          : target.nodeType === 'SHELTER'
            ? 0.9
            : target.nodeType === 'INFRASTRUCTURE'
              ? 0.85
              : target.nodeType === 'ROAD'
                ? 0.78
                : 0.65;

      const riskScore = Number(Math.min(100, severityFactor * targetCriticality * hopDecay * 100).toFixed(1));
      const confidence = Number(Math.min(0.99, curr.pathConfidence * edge.confidence * hopDecay).toFixed(2));
      const evidenceChain = [
        ...curr.evidence,
        `${edge.fromNode.label} --[${edge.edgeType}]--> ${target.label}${edge.evidence ? ` (${edge.evidence})` : ''}`,
      ];

      const recommendedAction =
        target.nodeType === 'HOSPITAL'
          ? 'Verify emergency detour corridors and alert ambulance dispatchers of potential access delay.'
          : target.nodeType === 'SHELTER'
            ? 'Validate shelter evacuation access routes and pre-stage backup transport.'
            : target.nodeType === 'ROAD'
              ? 'Inspect road segment condition; issue closure/detour if obstruction confirmed.'
              : 'Monitor infrastructure status and prepare utility/response contingency.';

      assessments.push({
        targetNodeId: target.id,
        targetEntityType: target.nodeType,
        targetEntityId: target.entityId,
        targetLabel: target.label,
        riskScore,
        confidence,
        isInferred: true,
        reason: `[INFERRED CASCADE] ${startNode.label} may impact ${target.label} via ${edge.edgeType} (hop ${curr.depth + 1})`,
        evidenceChain,
        recommendedAction,
      });

      if (!visited.has(target.id)) {
        visited.add(target.id);
        queue.push({
          nodeId: target.id,
          depth: curr.depth + 1,
          evidence: evidenceChain,
          pathConfidence: confidence,
        });
      }
    }
  }

  return assessments;
}

export class RiskService {
  async listRiskAssessments(filters?: { incidentId?: string; status?: string }) {
    const prisma = getPrisma();
    return prisma.riskAssessment.findMany({
      where: {
        ...(filters?.incidentId ? { incidentId: filters.incidentId } : {}),
        ...(filters?.status ? { status: filters.status } : {}),
      },
      include: {
        incident: { select: { id: true, trackingCode: true, title: true, severity: true, status: true } },
        targetNode: true,
      },
      orderBy: [{ riskScore: 'desc' }, { createdAt: 'desc' }],
    });
  }

  async evaluateCascadeForTrigger(input: {
    triggerEventType: string;
    triggerEntityId: string;
    incidentId?: string;
    startNodeKey?: string;
  }) {
    const prisma = getPrisma();

    let severityFactor = 0.65;
    let sourceConfidence = 0.8;

    if (input.incidentId) {
      const incident = await prisma.incident.findUnique({ where: { id: input.incidentId } });
      if (incident) {
        severityFactor = severityToFactor(incident.severity);
        sourceConfidence =
          incident.status === 'VERIFIED' || incident.status === 'ASSIGNED' || incident.status === 'IN_PROGRESS'
            ? 0.92
            : 0.68;
      }
    }

    const startKey =
      input.startNodeKey ||
      (input.incidentId ? `INCIDENT:${input.incidentId}` : null);

    const startNode = startKey
      ? await prisma.eventGraphNode.findUnique({ where: { nodeKey: startKey } })
      : await prisma.eventGraphNode.findFirst({ where: { entityId: input.triggerEntityId } });

    if (!startNode) return [];

    const edges = await prisma.eventGraphEdge.findMany({
      where: { status: 'ACTIVE' },
      include: { fromNode: true, toNode: true },
    });

    const computed = traverseCascadeInMemory(startNode, edges, severityFactor, sourceConfidence);
    const createdAssessments = [];

    for (const item of computed) {
      const assessment = await prisma.riskAssessment.create({
        data: {
          triggerEventType: input.triggerEventType,
          triggerEntityId: input.triggerEntityId,
          incidentId: input.incidentId ?? null,
          targetNodeId: item.targetNodeId,
          targetEntityType: item.targetEntityType,
          targetEntityId: item.targetEntityId,
          riskScore: item.riskScore,
          confidence: item.confidence,
          isInferred: true,
          reason: item.reason,
          evidenceJson: JSON.stringify(item.evidenceChain),
          recommendedAction: item.recommendedAction,
          status: 'ACTIVE',
          source: 'RISK_CASCADE_ENGINE',
        },
      });
      createdAssessments.push(assessment);
    }

    if (createdAssessments.length > 0) {
      const top = [...createdAssessments].sort((a, b) => b.riskScore - a.riskScore)[0];
      await notificationService.create({
        recipientRole: 'OPERATOR',
        incidentId: input.incidentId ?? null,
        type: 'RISK_ALERT_CREATED',
        severity: top.riskScore >= 75 ? 'CRITICAL' : 'WARNING',
        title: `Cascade Risk Alert (Score ${top.riskScore})`,
        message: `${top.reason}. Recommended: ${top.recommendedAction}`,
        payload: { count: createdAssessments.length, topRiskId: top.id, isInferred: true },
        source: 'RISK_CASCADE_ENGINE',
      });

      await domainEventBus.publish(
        'RISK_ALERT_CREATED',
        {
          triggerEventType: input.triggerEventType,
          incidentId: input.incidentId,
          assessments: createdAssessments,
        },
        { incidentId: input.incidentId }
      );
    }

    return createdAssessments;
  }
}

export const riskService = new RiskService();
