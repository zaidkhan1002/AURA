import { getPrisma } from '../config/database';
import { AppError } from '../middleware/errorHandler';
import { AuthPayload } from '../middleware/auth';
import { domainEventBus } from '../events/domainEventBus';
import { auditService } from './AuditService';

export type RoutingAlgorithm = 'BFS' | 'DFS' | 'DIJKSTRA' | 'ASTAR';

export interface RoadEdge {
  id: string;
  code: string;
  name: string;
  fromNodeCode: string;
  toNodeCode: string;
  fromLat: number;
  fromLng: number;
  toLat: number;
  toLng: number;
  distanceKm: number;
  baseTravelMinutes: number;
  trafficFactor: number;
  condition: string;
  accessibility: string;
  closureStatus: string;
}

export interface ComputedPathResult {
  algorithm: RoutingAlgorithm;
  startNodeCode: string;
  endNodeCode: string;
  pathNodes: string[];
  segmentIds: string[];
  segmentCodes: string[];
  totalDistanceKm: number;
  estimatedMinutes: number;
  found: boolean;
  isEstimated: true;
  isAlternative: boolean;
}

export function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function computeEdgeWeightMinutes(edge: RoadEdge): number {
  if (edge.closureStatus === 'CLOSED' || edge.accessibility === 'BLOCKED') {
    return Infinity;
  }
  const conditionMultiplier =
    edge.condition === 'FLOODED'
      ? 2.4
      : edge.condition === 'DAMAGED' || edge.condition === 'OBSTRUCTED'
        ? 1.8
        : 1.0;
  const partialPenalty = edge.closureStatus === 'PARTIAL' ? 1.5 : 1.0;
  return edge.baseTravelMinutes * edge.trafficFactor * conditionMultiplier * partialPenalty;
}

export function solveRouteInGraph(
  segments: RoadEdge[],
  startNodeCode: string,
  endNodeCode: string,
  algorithm: RoutingAlgorithm = 'DIJKSTRA',
  excludedSegmentIds: Set<string> = new Set(),
  isAlternative = false
): ComputedPathResult {
  const emptyResult: ComputedPathResult = {
    algorithm,
    startNodeCode,
    endNodeCode,
    pathNodes: [],
    segmentIds: [],
    segmentCodes: [],
    totalDistanceKm: 0,
    estimatedMinutes: 0,
    found: false,
    isEstimated: true,
    isAlternative,
  };

  if (startNodeCode === endNodeCode) {
    return {
      ...emptyResult,
      pathNodes: [startNodeCode],
      found: true,
    };
  }

  const adj = new Map<string, RoadEdge[]>();
  const nodeCoords = new Map<string, { lat: number; lng: number }>();

  for (const seg of segments) {
    nodeCoords.set(seg.fromNodeCode, { lat: seg.fromLat, lng: seg.fromLng });
    nodeCoords.set(seg.toNodeCode, { lat: seg.toLat, lng: seg.toLng });

    if (excludedSegmentIds.has(seg.id)) continue;
    if (computeEdgeWeightMinutes(seg) === Infinity) continue;

    const list = adj.get(seg.fromNodeCode) || [];
    list.push(seg);
    adj.set(seg.fromNodeCode, list);
  }

  if (algorithm === 'BFS') {
    const queue: string[] = [startNodeCode];
    const visited = new Set<string>([startNodeCode]);
    const parent = new Map<string, { prevNode: string; edge: RoadEdge }>();

    while (queue.length > 0) {
      const curr = queue.shift()!;
      if (curr === endNodeCode) break;
      for (const edge of adj.get(curr) || []) {
        if (!visited.has(edge.toNodeCode)) {
          visited.add(edge.toNodeCode);
          parent.set(edge.toNodeCode, { prevNode: curr, edge });
          queue.push(edge.toNodeCode);
        }
      }
    }
    return reconstructPath(parent, startNodeCode, endNodeCode, algorithm, isAlternative);
  }

  if (algorithm === 'DFS') {
    const stack: string[] = [startNodeCode];
    const visited = new Set<string>();
    const parent = new Map<string, { prevNode: string; edge: RoadEdge }>();

    while (stack.length > 0) {
      const curr = stack.pop()!;
      if (visited.has(curr)) continue;
      visited.add(curr);
      if (curr === endNodeCode) break;
      for (const edge of adj.get(curr) || []) {
        if (!visited.has(edge.toNodeCode)) {
          if (!parent.has(edge.toNodeCode)) {
            parent.set(edge.toNodeCode, { prevNode: curr, edge });
          }
          stack.push(edge.toNodeCode);
        }
      }
    }
    return reconstructPath(parent, startNodeCode, endNodeCode, algorithm, isAlternative);
  }

  // Dijkstra & A*
  const gScore = new Map<string, number>([[startNodeCode, 0]]);
  const fScore = new Map<string, number>();
  const parent = new Map<string, { prevNode: string; edge: RoadEdge }>();
  const openSet = new Set<string>([startNodeCode]);
  const closedSet = new Set<string>();

  const heuristicMinutes = (nodeCode: string): number => {
    if (algorithm !== 'ASTAR') return 0;
    const c1 = nodeCoords.get(nodeCode);
    const c2 = nodeCoords.get(endNodeCode);
    if (!c1 || !c2) return 0;
    // Optimistic travel speed 60 km/h => 1 min per km
    return haversineKm(c1.lat, c1.lng, c2.lat, c2.lng) * 1.0;
  };

  fScore.set(startNodeCode, heuristicMinutes(startNodeCode));

  while (openSet.size > 0) {
    let current: string | null = null;
    let lowestF = Infinity;
    for (const n of openSet) {
      const score = fScore.get(n) ?? Infinity;
      if (score < lowestF) {
        lowestF = score;
        current = n;
      }
    }

    if (!current) break;
    if (current === endNodeCode) {
      return reconstructPath(parent, startNodeCode, endNodeCode, algorithm, isAlternative);
    }

    openSet.delete(current);
    closedSet.add(current);

    const currG = gScore.get(current) ?? Infinity;
    for (const edge of adj.get(current) || []) {
      if (closedSet.has(edge.toNodeCode)) continue;
      const weight = computeEdgeWeightMinutes(edge);
      if (weight === Infinity) continue;

      const tentativeG = currG + weight;
      if (tentativeG < (gScore.get(edge.toNodeCode) ?? Infinity)) {
        parent.set(edge.toNodeCode, { prevNode: current, edge });
        gScore.set(edge.toNodeCode, tentativeG);
        fScore.set(edge.toNodeCode, tentativeG + heuristicMinutes(edge.toNodeCode));
        openSet.add(edge.toNodeCode);
      }
    }
  }

  return emptyResult;
}

function reconstructPath(
  parent: Map<string, { prevNode: string; edge: RoadEdge }>,
  startNodeCode: string,
  endNodeCode: string,
  algorithm: RoutingAlgorithm,
  isAlternative: boolean
): ComputedPathResult {
  if (!parent.has(endNodeCode)) {
    return {
      algorithm,
      startNodeCode,
      endNodeCode,
      pathNodes: [],
      segmentIds: [],
      segmentCodes: [],
      totalDistanceKm: 0,
      estimatedMinutes: 0,
      found: false,
      isEstimated: true,
      isAlternative,
    };
  }

  const pathNodes: string[] = [endNodeCode];
  const segmentIds: string[] = [];
  const segmentCodes: string[] = [];
  let totalDistanceKm = 0;
  let estimatedMinutes = 0;

  let curr = endNodeCode;
  while (curr !== startNodeCode) {
    const step = parent.get(curr);
    if (!step) break;
    segmentIds.unshift(step.edge.id);
    segmentCodes.unshift(step.edge.code);
    totalDistanceKm += step.edge.distanceKm;
    estimatedMinutes += computeEdgeWeightMinutes(step.edge);
    pathNodes.unshift(step.prevNode);
    curr = step.prevNode;
  }

  return {
    algorithm,
    startNodeCode,
    endNodeCode,
    pathNodes,
    segmentIds,
    segmentCodes,
    totalDistanceKm: Number(totalDistanceKm.toFixed(2)),
    estimatedMinutes: Number(estimatedMinutes.toFixed(2)),
    found: true,
    isEstimated: true,
    isAlternative,
  };
}

export class RoadNetworkService {
  async listRoads() {
    const prisma = getPrisma();
    return prisma.roadSegment.findMany({
      orderBy: { code: 'asc' },
    });
  }

  async findNearestNode(lat: number, lng: number): Promise<{ nodeCode: string; lat: number; lng: number }> {
    const roads = await this.listRoads();
    let bestNode = 'N3';
    let bestLat = lat;
    let bestLng = lng;
    let bestDist = Infinity;

    for (const seg of roads) {
      const d1 = haversineKm(lat, lng, seg.fromLat, seg.fromLng);
      if (d1 < bestDist) {
        bestDist = d1;
        bestNode = seg.fromNodeCode;
        bestLat = seg.fromLat;
        bestLng = seg.fromLng;
      }
      const d2 = haversineKm(lat, lng, seg.toLat, seg.toLng);
      if (d2 < bestDist) {
        bestDist = d2;
        bestNode = seg.toNodeCode;
        bestLat = seg.toLat;
        bestLng = seg.toLng;
      }
    }

    return { nodeCode: bestNode, lat: bestLat, lng: bestLng };
  }

  async updateRoadStatus(
    roadId: string,
    updates: {
      closureStatus?: 'OPEN' | 'PARTIAL' | 'CLOSED';
      condition?: 'GOOD' | 'FLOODED' | 'DAMAGED' | 'OBSTRUCTED';
      accessibility?: 'FULL' | 'RESTRICTED' | 'EMERGENCY_ONLY' | 'BLOCKED';
      trafficFactor?: number;
      reason?: string;
      incidentId?: string;
    },
    actor: AuthPayload
  ) {
    const prisma = getPrisma();
    const existing = await prisma.roadSegment.findUnique({ where: { id: roadId } });
    if (!existing) {
      throw new AppError(404, 'ROAD_NOT_FOUND', `Road segment ${roadId} not found`);
    }

    const nextClosure = updates.closureStatus ?? existing.closureStatus;
    const nextCondition = updates.condition ?? existing.condition;
    const nextAccessibility =
      updates.accessibility ??
      (nextClosure === 'CLOSED' ? 'BLOCKED' : nextClosure === 'PARTIAL' ? 'RESTRICTED' : 'FULL');
    const nextTraffic = updates.trafficFactor ?? existing.trafficFactor;

    const updated = await prisma.$transaction(async (tx) => {
      const road = await tx.roadSegment.update({
        where: { id: roadId },
        data: {
          closureStatus: nextClosure,
          condition: nextCondition,
          accessibility: nextAccessibility,
          trafficFactor: nextTraffic,
          updatedById: actor.userId,
          source: actor.role === 'FIELD_RESPONDER' ? 'FIELD_OBSERVATION' : 'OPERATOR_ACTION',
        },
      });

      // Mirror closure to paired reverse segment if it exists (e.g. ROAD_104 <-> ROAD_104_REV)
      const reverseCode = existing.code.endsWith('_REV')
        ? existing.code.replace(/_REV$/, '')
        : `${existing.code}_REV`;
      const reverseSeg = await tx.roadSegment.findUnique({ where: { code: reverseCode } });
      if (reverseSeg) {
        await tx.roadSegment.update({
          where: { id: reverseSeg.id },
          data: {
            closureStatus: nextClosure,
            condition: nextCondition,
            accessibility: nextAccessibility,
            trafficFactor: nextTraffic,
            updatedById: actor.userId,
          },
        });
      }

      await tx.statusHistory.create({
        data: {
          entityType: 'ROAD_SEGMENT',
          entityId: roadId,
          incidentId: updates.incidentId ?? null,
          fromStatus: existing.closureStatus,
          toStatus: nextClosure,
          changedById: actor.userId,
          reason: updates.reason ?? `Road condition ${nextCondition}, closure ${nextClosure}`,
          source: 'ROAD_NETWORK_SERVICE',
        },
      });

      return road;
    });

    await auditService.record({
      actorId: actor.userId,
      actorRole: actor.role,
      action: 'ROAD_STATUS_UPDATED',
      entityType: 'ROAD_SEGMENT',
      entityId: roadId,
      incidentId: updates.incidentId ?? null,
      before: {
        closureStatus: existing.closureStatus,
        condition: existing.condition,
        accessibility: existing.accessibility,
      },
      after: {
        closureStatus: updated.closureStatus,
        condition: updated.condition,
        accessibility: updated.accessibility,
      },
      source: 'ROAD_NETWORK_SERVICE',
    });

    await domainEventBus.publish(
      'ROAD_STATUS_CHANGED',
      {
        road: updated,
        previousClosureStatus: existing.closureStatus,
        reason: updates.reason,
        incidentId: updates.incidentId,
      },
      { actorId: actor.userId, incidentId: updates.incidentId }
    );

    return updated;
  }

  async calculateRoute(input: {
    startNodeCode?: string;
    endNodeCode?: string;
    originLat?: number;
    originLng?: number;
    destLat?: number;
    destLng?: number;
    algorithm?: RoutingAlgorithm;
    includeAlternatives?: boolean;
    assignmentId?: string;
    persist?: boolean;
  }) {
    const prisma = getPrisma();
    const segments = await this.listRoads();

    let startNode = input.startNodeCode;
    let endNode = input.endNodeCode;
    let originLat = input.originLat ?? 37.770;
    let originLng = input.originLng ?? -122.430;
    let destLat = input.destLat ?? 37.777;
    let destLng = input.destLng ?? -122.404;

    if (!startNode && input.originLat !== undefined && input.originLng !== undefined) {
      const nearest = await this.findNearestNode(input.originLat, input.originLng);
      startNode = nearest.nodeCode;
    }
    if (!endNode && input.destLat !== undefined && input.destLng !== undefined) {
      const nearest = await this.findNearestNode(input.destLat, input.destLng);
      endNode = nearest.nodeCode;
    }

    if (!startNode || !endNode) {
      throw new AppError(400, 'MISSING_ROUTE_ENDPOINTS', 'Provide startNodeCode/endNodeCode or origin/destination coordinates');
    }

    // Lookup node coords if omitted
    for (const seg of segments) {
      if (seg.fromNodeCode === startNode) {
        originLat = seg.fromLat;
        originLng = seg.fromLng;
      }
      if (seg.toNodeCode === endNode) {
        destLat = seg.toLat;
        destLng = seg.toLng;
      }
    }

    const algorithm: RoutingAlgorithm = input.algorithm || 'ASTAR';
    const primary = solveRouteInGraph(segments, startNode, endNode, algorithm);

    const alternatives: ComputedPathResult[] = [];
    if (input.includeAlternatives !== false && primary.found && primary.segmentIds.length > 0) {
      const seenKeys = new Set<string>([primary.pathNodes.join('->')]);
      for (const segId of primary.segmentIds) {
        const alt = solveRouteInGraph(segments, startNode, endNode, algorithm, new Set([segId]), true);
        if (alt.found) {
          const key = alt.pathNodes.join('->');
          if (!seenKeys.has(key)) {
            seenKeys.add(key);
            alternatives.push(alt);
          }
        }
      }
      alternatives.sort((a, b) => a.estimatedMinutes - b.estimatedMinutes);
    }

    let persistedPrimary = null;
    if (input.persist !== false) {
      persistedPrimary = await prisma.routeCalculation.create({
        data: {
          algorithm,
          originLat,
          originLng,
          destLat,
          destLng,
          startNodeCode: startNode,
          endNodeCode: endNode,
          pathNodesJson: JSON.stringify(primary.pathNodes),
          segmentIdsJson: JSON.stringify(primary.segmentIds),
          totalDistanceKm: primary.totalDistanceKm,
          estimatedMinutes: primary.estimatedMinutes,
          isEstimated: true,
          isAlternative: false,
          status: primary.found ? 'COMPUTED' : 'NO_ROUTE_FOUND',
          assignmentId: input.assignmentId ?? null,
          source: 'ROUTING_ENGINE',
        },
      });
    }

    return {
      primary,
      alternatives: alternatives.slice(0, 2),
      persistedRoute: persistedPrimary,
      label: 'ESTIMATED_OR_SIMULATED_TRAVEL_TIME',
    };
  }

  async listRecentRoutes() {
    const prisma = getPrisma();
    return prisma.routeCalculation.findMany({
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
  }

  async applyTrafficLoad(
    updates: Array<{ roadId: string; trafficFactor: number }>,
    actor: AuthPayload
  ) {
    const results = [];
    for (const u of updates) {
      const updated = await this.updateRoadStatus(
        u.roadId,
        {
          trafficFactor: u.trafficFactor,
          reason: `Traffic load factor updated to ${u.trafficFactor}x (estimated)`,
        },
        actor
      );
      results.push(updated);
    }
    return results;
  }

  async computeFloydWarshallMatrix() {
    const segments = await this.listRoads();
    const nodeSet = new Set<string>();
    for (const s of segments) {
      nodeSet.add(s.fromNodeCode);
      nodeSet.add(s.toNodeCode);
    }
    const nodes = Array.from(nodeSet).sort();
    const n = nodes.length;
    const indexByNode = new Map(nodes.map((code, i) => [code, i]));

    const dist: number[][] = Array.from({ length: n }, (_, i) =>
      Array.from({ length: n }, (_, j) => (i === j ? 0 : Infinity))
    );

    for (const seg of segments) {
      const w = computeEdgeWeightMinutes(seg);
      if (w === Infinity) continue;
      const u = indexByNode.get(seg.fromNodeCode)!;
      const v = indexByNode.get(seg.toNodeCode)!;
      if (w < dist[u][v]) dist[u][v] = w;
    }

    for (let k = 0; k < n; k++) {
      for (let i = 0; i < n; i++) {
        for (let j = 0; j < n; j++) {
          if (dist[i][k] + dist[k][j] < dist[i][j]) {
            dist[i][j] = dist[i][k] + dist[k][j];
          }
        }
      }
    }

    const matrix = nodes.map((fromCode, i) => ({
      fromNode: fromCode,
      distancesMinutes: Object.fromEntries(
        nodes.map((toCode, j) => [
          toCode,
          dist[i][j] === Infinity ? null : Number(dist[i][j].toFixed(2)),
        ])
      ),
    }));

    return {
      algorithm: 'FLOYD_WARSHALL',
      isEstimated: true,
      nodes,
      matrix,
    };
  }
}

export const roadNetworkService = new RoadNetworkService();
