import { getPrisma } from '../config/database';
import { AppError } from '../middleware/errorHandler';
import { AuthPayload } from '../middleware/auth';
import { auditService } from './AuditService';
import { RoadEdge, solveRouteInGraph } from './RoadNetworkService';
import {
  ComputedCascadeAssessment,
  GraphEdgeLike,
  GraphNodeLike,
  severityToFactor,
  traverseCascadeInMemory,
} from './RiskService';
import { scoreResourceCandidate } from './AssignmentService';

export interface HypotheticalEvent {
  type: 'ROAD_CLOSURE' | 'FLOOD_INCIDENT' | 'RESOURCE_UNAVAILABLE';
  roadCode?: string;
  resourceCode?: string;
  severity?: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  affectedNodeCode?: string;
  description?: string;
}

export class SimulationService {
  async listScenarios() {
    const prisma = getPrisma();
    return prisma.simulationScenario.findMany({
      include: {
        createdBy: { select: { id: true, name: true, role: true } },
        results: { orderBy: { createdAt: 'desc' } },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async runScenario(
    input: {
      name: string;
      description: string;
      hypotheticalEvents: HypotheticalEvent[];
    },
    actor: AuthPayload
  ) {
    const prisma = getPrisma();

    // Snapshot operational state (READ-ONLY — never mutated)
    const [roads, facilities, resources, graphNodes, graphEdges] = await Promise.all([
      prisma.roadSegment.findMany(),
      prisma.facility.findMany(),
      prisma.resource.findMany(),
      prisma.eventGraphNode.findMany(),
      prisma.eventGraphEdge.findMany({ include: { fromNode: true, toNode: true } }),
    ]);

    const baselineSnapshot = {
      capturedAt: new Date().toISOString(),
      roadCount: roads.length,
      openRoads: roads.filter((r) => r.closureStatus === 'OPEN').length,
      availableResources: resources.filter((r) => r.status === 'AVAILABLE').length,
      graphNodes: graphNodes.length,
      graphEdges: graphEdges.length,
    };

    // Clone road edges, resources, and EventGraph into isolated simulation memory
    const simRoads: RoadEdge[] = roads.map((r) => ({ ...r }));
    const simResources = resources.map((r) => ({ ...r }));
    const simNodes: GraphNodeLike[] = graphNodes.map((n) => ({ ...n }));
    const simEdges: GraphEdgeLike[] = graphEdges.map((e) => ({ ...e }));

    const affectedEntities: Array<{ type: string; code: string; impact: string; isSimulated: true }> = [];
    const simulatedCascadeRisks: Array<ComputedCascadeAssessment & { isSimulated: true }> = [];
    const simulatedAllocations: Array<{
      targetRoadOrNode: string;
      recommendedResourceCode: string;
      priorityScore: number;
      estimatedMinutes: number;
      routePath: string[];
      isSimulated: true;
    }> = [];

    for (const evt of input.hypotheticalEvents) {
      if ((evt.type === 'ROAD_CLOSURE' || evt.type === 'FLOOD_INCIDENT') && evt.roadCode) {
        for (const sr of simRoads) {
          if (sr.code === evt.roadCode || sr.code === `${evt.roadCode}_REV`) {
            sr.closureStatus = 'CLOSED';
            sr.accessibility = 'BLOCKED';
            sr.condition = 'FLOODED';
          }
        }

        affectedEntities.push({
          type: evt.type === 'FLOOD_INCIDENT' ? 'FLOOD_ZONE' : 'ROAD',
          code: evt.roadCode,
          impact:
            evt.type === 'FLOOD_INCIDENT'
              ? `Simulated ${evt.severity || 'HIGH'} flood affecting ${evt.roadCode}`
              : 'Simulated road closure & obstruction',
          isSimulated: true,
        });

        // Reuse shared Graph + Risk cascade engine in isolated memory
        const roadGraphNode = simNodes.find((n) => n.nodeKey === `ROAD:${evt.roadCode}`);
        if (roadGraphNode) {
          const simIncidentNode: GraphNodeLike = {
            id: `SIM-INC-${evt.roadCode}`,
            nodeKey: `SIM:INCIDENT:${evt.roadCode}`,
            nodeType: 'INCIDENT',
            entityId: `SIM-${evt.roadCode}`,
            label: `[SIMULATED] ${evt.type} on ${evt.roadCode}`,
          };
          simNodes.push(simIncidentNode);
          simEdges.push({
            fromNodeId: simIncidentNode.id,
            toNodeId: roadGraphNode.id,
            edgeType: 'AFFECTS',
            confidence: 0.9,
            status: 'ACTIVE',
            evidence: `Simulated impact on ${evt.roadCode}`,
            fromNode: simIncidentNode,
            toNode: roadGraphNode,
          });

          const cascade = traverseCascadeInMemory(
            simIncidentNode,
            simEdges,
            severityToFactor(evt.severity || 'HIGH'),
            0.9
          );
          for (const item of cascade) {
            simulatedCascadeRisks.push({ ...item, isSimulated: true });
          }
        }

        // Reuse shared Routing + Resource Allocation scoring for the affected road node
        const targetRoadSeg = simRoads.find((r) => r.code === evt.roadCode);
        if (targetRoadSeg) {
          const candidates = simResources
            .filter((r) => r.status === 'AVAILABLE')
            .map((r) => {
              const caps: string[] = JSON.parse(r.capabilitiesJson || '[]');
              const route = solveRouteInGraph(simRoads, r.nearestNode, targetRoadSeg.fromNodeCode, 'ASTAR');
              const scored = scoreResourceCandidate(
                'FLOOD',
                evt.severity || 'HIGH',
                caps,
                route.estimatedMinutes,
                route.found
              );
              return scored
                ? {
                    targetRoadOrNode: evt.roadCode!,
                    recommendedResourceCode: r.code,
                    priorityScore: scored.priorityScore,
                    estimatedMinutes: route.estimatedMinutes,
                    routePath: route.pathNodes,
                    isSimulated: true as const,
                  }
                : null;
            })
            .filter((x): x is NonNullable<typeof x> => x !== null)
            .sort((a, b) => b.priorityScore - a.priorityScore);

          if (candidates[0]) {
            simulatedAllocations.push(candidates[0]);
          }
        }
      }

      if (evt.type === 'RESOURCE_UNAVAILABLE' && evt.resourceCode) {
        const res = simResources.find((r) => r.code === evt.resourceCode);
        if (res) {
          res.status = 'OFFLINE';
          affectedEntities.push({
            type: 'RESOURCE',
            code: res.code,
            impact: 'Simulated resource offline/unavailable',
            isSimulated: true,
          });
        }
      }
    }

    // Compare baseline vs simulated emergency corridor routes using shared solveRouteInGraph
    const pairs = [
      { label: 'Depot (N1) -> Metro General Hospital (N6)', from: 'N1', to: 'N6' },
      { label: 'Riverfront (N2) -> Metro General Hospital (N6)', from: 'N2', to: 'N6' },
      { label: 'Depot (N1) -> Highland Shelter (N8)', from: 'N1', to: 'N8' },
    ];

    const routeChanges = pairs.map((p) => {
      const baseRoute = solveRouteInGraph(roads, p.from, p.to, 'ASTAR');
      const simRoute = solveRouteInGraph(simRoads, p.from, p.to, 'ASTAR');
      return {
        corridor: p.label,
        isSimulated: true,
        baselinePath: baseRoute.pathNodes,
        baselineMinutes: baseRoute.estimatedMinutes,
        simulatedPath: simRoute.pathNodes,
        simulatedMinutes: simRoute.estimatedMinutes,
        simulatedRouteFound: simRoute.found,
        delayMinutes:
          simRoute.found && baseRoute.found
            ? Number((simRoute.estimatedMinutes - baseRoute.estimatedMinutes).toFixed(2))
            : null,
      };
    });

    const availableSimulatedResources = simResources.filter((r) => r.status === 'AVAILABLE');
    const resourceShortages: Array<{ capability: string; reason: string; isSimulated: true }> = [];
    for (const reqCap of ['WATER_RESCUE', 'MEDICAL', 'FIRE', 'DEBRIS_CLEARING']) {
      const matching = availableSimulatedResources.filter((r) =>
        (JSON.parse(r.capabilitiesJson || '[]') as string[]).includes(reqCap)
      );
      if (matching.length === 0) {
        resourceShortages.push({
          capability: reqCap,
          reason: `[SIMULATED] Zero available units with capability ${reqCap}`,
          isSimulated: true,
        });
      }
    }

    const avgBaseTime =
      routeChanges.reduce((acc, r) => acc + r.baselineMinutes, 0) / Math.max(1, routeChanges.length);
    const validSimRoutes = routeChanges.filter((r) => r.simulatedRouteFound);
    const avgSimTime =
      validSimRoutes.length > 0
        ? validSimRoutes.reduce((acc, r) => acc + r.simulatedMinutes, 0) / validSimRoutes.length
        : 0;

    const scenario = await prisma.simulationScenario.create({
      data: {
        name: input.name,
        description: input.description,
        createdById: actor.userId,
        baselineSnapshotJson: JSON.stringify(baselineSnapshot),
        hypotheticalEventsJson: JSON.stringify(input.hypotheticalEvents),
        status: 'COMPLETED',
        source: 'SIMULATION_SANDBOX',
      },
    });

    const result = await prisma.simulationResult.create({
      data: {
        scenarioId: scenario.id,
        isSimulated: true,
        affectedEntitiesJson: JSON.stringify(affectedEntities),
        routeChangesJson: JSON.stringify(routeChanges),
        resourceShortagesJson: JSON.stringify(resourceShortages),
        baselineMetricsJson: JSON.stringify({
          isSimulated: false,
          avgResponseMinutes: Number(avgBaseTime.toFixed(2)),
          availableResources: baselineSnapshot.availableResources,
          openRoads: baselineSnapshot.openRoads,
          facilitiesCount: facilities.length,
        }),
        simulatedMetricsJson: JSON.stringify({
          isSimulated: true,
          avgResponseMinutes: Number(avgSimTime.toFixed(2)),
          availableResources: availableSimulatedResources.length,
          openRoads: simRoads.filter((r) => r.closureStatus === 'OPEN').length,
          unreachableCorridors: routeChanges.filter((r) => !r.simulatedRouteFound).length,
          cascadeRiskCount: simulatedCascadeRisks.length,
          topCascadeRisks: simulatedCascadeRisks.slice(0, 5),
          simulatedAllocations,
        }),
        summary: `[SIMULATED] Evaluated ${input.hypotheticalEvents.length} event(s) across Graph, Risk (${simulatedCascadeRisks.length} cascade impact(s)), Routing (avg ETA ${avgBaseTime.toFixed(1)} -> ${avgSimTime.toFixed(1)} min est.), and Allocation (${simulatedAllocations.length} unit recommendation(s)). Live operational data untouched.`,
        status: 'COMPLETED',
        source: 'SIMULATION_SANDBOX',
      },
    });

    await auditService.record({
      actorId: actor.userId,
      actorRole: actor.role,
      action: 'SIMULATION_EXECUTED',
      entityType: 'SIMULATION_SCENARIO',
      entityId: scenario.id,
      after: {
        name: scenario.name,
        events: input.hypotheticalEvents.length,
        cascadeRisks: simulatedCascadeRisks.length,
      },
      source: 'SIMULATION_SANDBOX',
    });

    return { scenario, result };
  }

  async resetScenario(scenarioId: string, actor: AuthPayload) {
    const prisma = getPrisma();
    const existing = await prisma.simulationScenario.findUnique({ where: { id: scenarioId } });
    if (!existing) {
      throw new AppError(404, 'SCENARIO_NOT_FOUND', `Simulation scenario ${scenarioId} not found`);
    }

    const updated = await prisma.simulationScenario.update({
      where: { id: scenarioId },
      data: { status: 'RESET', hypotheticalEventsJson: '[]' },
      include: { results: true },
    });

    await auditService.record({
      actorId: actor.userId,
      actorRole: actor.role,
      action: 'SIMULATION_RESET',
      entityType: 'SIMULATION_SCENARIO',
      entityId: scenarioId,
      source: 'SIMULATION_SANDBOX',
    });

    return updated;
  }
}

export const simulationService = new SimulationService();
