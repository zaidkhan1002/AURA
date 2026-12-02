import { getPrisma } from '../config/database';
import { domainEventBus } from '../events/domainEventBus';
import { haversineKm } from './RoadNetworkService';

export class EventGraphService {
  async getFullGraph() {
    const prisma = getPrisma();
    const [nodes, edges] = await Promise.all([
      prisma.eventGraphNode.findMany({ orderBy: { createdAt: 'asc' } }),
      prisma.eventGraphEdge.findMany({
        include: {
          fromNode: { select: { id: true, nodeKey: true, nodeType: true, label: true, entityId: true } },
          toNode: { select: { id: true, nodeKey: true, nodeType: true, label: true, entityId: true } },
        },
        orderBy: { createdAt: 'asc' },
      }),
    ]);

    return { nodes, edges };
  }

  async syncIncidentToGraph(incidentId: string, actorId?: string) {
    const prisma = getPrisma();
    const incident = await prisma.incident.findUnique({ where: { id: incidentId } });
    if (!incident) return null;

    const incNode = await prisma.eventGraphNode.upsert({
      where: { nodeKey: `INCIDENT:${incident.id}` },
      update: {
        label: `${incident.trackingCode}: ${incident.title}`,
        status: incident.status,
        metadataJson: JSON.stringify({
          category: incident.category,
          severity: incident.severity,
          latitude: incident.latitude,
          longitude: incident.longitude,
        }),
      },
      create: {
        nodeKey: `INCIDENT:${incident.id}`,
        nodeType: 'INCIDENT',
        entityId: incident.id,
        label: `${incident.trackingCode}: ${incident.title}`,
        status: incident.status,
        metadataJson: JSON.stringify({
          category: incident.category,
          severity: incident.severity,
          latitude: incident.latitude,
          longitude: incident.longitude,
        }),
        source: 'EVENT_GRAPH_ENGINE',
      },
    });

    // Connect incident to nearby roads & facilities within 1.5 km
    const [roads, facilities] = await Promise.all([
      prisma.roadSegment.findMany(),
      prisma.facility.findMany(),
    ]);

    const affectedNodeIds: string[] = [incNode.id];

    for (const road of roads) {
      if (road.code.endsWith('_REV')) continue;
      const midLat = (road.fromLat + road.toLat) / 2;
      const midLng = (road.fromLng + road.toLng) / 2;
      const distKm = haversineKm(incident.latitude, incident.longitude, midLat, midLng);

      if (distKm <= 0.95) {
        const roadNode = await prisma.eventGraphNode.findUnique({
          where: { nodeKey: `ROAD:${road.code}` },
        });
        if (roadNode) {
          const roadImpacting = ['FLOOD', 'ROAD_COLLAPSE', 'LANDSLIDE', 'FIRE', 'ACCIDENT'].includes(
            incident.category
          );
          const edgeType = roadImpacting ? 'AFFECTS' : 'LOCATED_NEAR';
          await prisma.eventGraphEdge.upsert({
            where: {
              fromNodeId_toNodeId_edgeType: {
                fromNodeId: incNode.id,
                toNodeId: roadNode.id,
                edgeType,
              },
            },
            update: {
              weight: Number(Math.max(0.2, 1 - distKm).toFixed(2)),
              confidence: incident.status === 'VERIFIED' ? 0.95 : 0.7,
              status: 'ACTIVE',
              evidence: `Incident located ${distKm.toFixed(2)} km from ${road.code} (${road.name})`,
            },
            create: {
              fromNodeId: incNode.id,
              toNodeId: roadNode.id,
              edgeType,
              weight: Number(Math.max(0.2, 1 - distKm).toFixed(2)),
              confidence: incident.status === 'VERIFIED' ? 0.95 : 0.7,
              status: 'ACTIVE',
              evidence: `Incident located ${distKm.toFixed(2)} km from ${road.code} (${road.name})`,
              source: 'EVENT_GRAPH_ENGINE',
            },
          });
          affectedNodeIds.push(roadNode.id);
        }
      }
    }

    for (const fac of facilities) {
      const distKm = haversineKm(incident.latitude, incident.longitude, fac.latitude, fac.longitude);
      const needsMedicalAccess =
        ['MEDICAL', 'ACCIDENT', 'FIRE'].includes(incident.category) && fac.facilityType === 'HOSPITAL';
      const affectsCivic =
        ['CIVIC_INFRASTRUCTURE', 'POWER_OUTAGE'].includes(incident.category) &&
        (fac.facilityType === 'INFRASTRUCTURE' || fac.facilityType === 'CIVIC_SERVICE');

      if (distKm <= 1.2 || needsMedicalAccess) {
        const facNode = await prisma.eventGraphNode.findUnique({
          where: { nodeKey: `FACILITY:${fac.code}` },
        });
        if (facNode) {
          const edgeType = needsMedicalAccess
            ? 'REQUIRES_ACCESS_TO'
            : affectsCivic
              ? 'AFFECTS'
              : 'LOCATED_NEAR';
          await prisma.eventGraphEdge.upsert({
            where: {
              fromNodeId_toNodeId_edgeType: {
                fromNodeId: incNode.id,
                toNodeId: facNode.id,
                edgeType,
              },
            },
            update: {
              weight: Number(Math.max(0.15, 1 - distKm / 3).toFixed(2)),
              confidence: 0.9,
              status: 'ACTIVE',
              evidence: `${incident.category} ${edgeType.toLowerCase().replace(/_/g, ' ')} ${fac.name} (${distKm.toFixed(2)} km)`,
            },
            create: {
              fromNodeId: incNode.id,
              toNodeId: facNode.id,
              edgeType,
              weight: Number(Math.max(0.15, 1 - distKm / 3).toFixed(2)),
              confidence: 0.9,
              status: 'ACTIVE',
              evidence: `${incident.category} ${edgeType.toLowerCase().replace(/_/g, ' ')} ${fac.name} (${distKm.toFixed(2)} km)`,
              source: 'EVENT_GRAPH_ENGINE',
            },
          });
          affectedNodeIds.push(facNode.id);
        }
      }
    }

    await domainEventBus.publish(
      'GRAPH_UPDATED',
      {
        trigger: 'INCIDENT_SYNC',
        incidentId,
        affectedNodeIds,
      },
      { actorId, incidentId }
    );

    return incNode;
  }

  async syncRoadClosureToGraph(roadId: string, closureStatus: string, incidentId?: string, actorId?: string) {
    const prisma = getPrisma();
    const road = await prisma.roadSegment.findUnique({ where: { id: roadId } });
    if (!road) return null;

    const canonicalCode = road.code.replace(/_REV$/, '');
    const roadNode = await prisma.eventGraphNode.findUnique({
      where: { nodeKey: `ROAD:${canonicalCode}` },
    });
    if (!roadNode) return null;

    await prisma.eventGraphNode.update({
      where: { id: roadNode.id },
      data: { status: closureStatus },
    });

    // Propagate BLOCKS / REDUCES_ACCESS_TO to downstream connected roads & facilities
    const outgoing = await prisma.eventGraphEdge.findMany({
      where: { fromNodeId: roadNode.id },
      include: { toNode: true },
    });

    const affectedNodeIds: string[] = [roadNode.id];
    for (const edge of outgoing) {
      affectedNodeIds.push(edge.toNodeId);
      if (closureStatus === 'CLOSED') {
        await prisma.eventGraphEdge.upsert({
          where: {
            fromNodeId_toNodeId_edgeType: {
              fromNodeId: roadNode.id,
              toNodeId: edge.toNodeId,
              edgeType: edge.toNode.nodeType === 'ROAD' ? 'BLOCKS' : 'REDUCES_ACCESS_TO',
            },
          },
          update: {
            status: 'ACTIVE',
            confidence: 0.95,
            evidence: `${canonicalCode} is CLOSED, impacting ${edge.toNode.label}`,
          },
          create: {
            fromNodeId: roadNode.id,
            toNodeId: edge.toNodeId,
            edgeType: edge.toNode.nodeType === 'ROAD' ? 'BLOCKS' : 'REDUCES_ACCESS_TO',
            weight: 1.0,
            confidence: 0.95,
            status: 'ACTIVE',
            evidence: `${canonicalCode} is CLOSED, impacting ${edge.toNode.label}`,
            source: 'EVENT_GRAPH_ENGINE',
          },
        });
      } else if (closureStatus === 'OPEN') {
        await prisma.eventGraphEdge.updateMany({
          where: {
            fromNodeId: roadNode.id,
            edgeType: { in: ['BLOCKS', 'REDUCES_ACCESS_TO'] },
          },
          data: { status: 'RESOLVED' },
        });
      }
    }

    await domainEventBus.publish(
      'GRAPH_UPDATED',
      {
        trigger: 'ROAD_STATUS_CHANGED',
        roadId,
        roadNodeKey: roadNode.nodeKey,
        closureStatus,
        incidentId,
        affectedNodeIds,
      },
      { actorId, incidentId }
    );

    return roadNode;
  }

  async linkIncidentRelationInGraph(sourceIncidentId: string, targetIncidentId: string, relationType: string, similarityScore: number) {
    const prisma = getPrisma();
    const [srcNode, tgtNode] = await Promise.all([
      prisma.eventGraphNode.findUnique({ where: { nodeKey: `INCIDENT:${sourceIncidentId}` } }),
      prisma.eventGraphNode.findUnique({ where: { nodeKey: `INCIDENT:${targetIncidentId}` } }),
    ]);

    if (!srcNode || !tgtNode) return null;

    const edge = await prisma.eventGraphEdge.upsert({
      where: {
        fromNodeId_toNodeId_edgeType: {
          fromNodeId: srcNode.id,
          toNodeId: tgtNode.id,
          edgeType: relationType === 'CONFIRMED_DUPLICATE' ? 'LOCATED_NEAR' : 'AFFECTS',
        },
      },
      update: {
        confidence: similarityScore,
        status: 'ACTIVE',
        evidence: `Confirmed incident relation (${relationType})`,
      },
      create: {
        fromNodeId: srcNode.id,
        toNodeId: tgtNode.id,
        edgeType: relationType === 'CONFIRMED_DUPLICATE' ? 'LOCATED_NEAR' : 'AFFECTS',
        weight: similarityScore,
        confidence: similarityScore,
        status: 'ACTIVE',
        evidence: `Confirmed incident relation (${relationType})`,
        source: 'EVENT_GRAPH_ENGINE',
      },
    });

    await domainEventBus.publish(
      'GRAPH_UPDATED',
      {
        trigger: 'INCIDENT_RELATION_CREATED',
        incidentId: sourceIncidentId,
        affectedNodeIds: [srcNode.id, tgtNode.id],
      },
      { incidentId: sourceIncidentId }
    );

    return edge;
  }

  async getEntityChain(entityId: string) {
    const prisma = getPrisma();
    const startNode = await prisma.eventGraphNode.findFirst({
      where: {
        OR: [{ entityId }, { id: entityId }, { nodeKey: entityId }],
      },
    });

    if (!startNode) {
      return { root: null, nodes: [], edges: [], chains: [] };
    }

    const allEdges = await prisma.eventGraphEdge.findMany({
      where: { status: 'ACTIVE' },
      include: { fromNode: true, toNode: true },
    });

    const visitedNodes = new Map<string, typeof startNode>([[startNode.id, startNode]]);
    const collectedEdges: typeof allEdges = [];
    const chains: string[][] = [];

    const queue: Array<{ nodeId: string; path: string[]; depth: number }> = [
      { nodeId: startNode.id, path: [startNode.label], depth: 0 },
    ];

    while (queue.length > 0) {
      const current = queue.shift()!;
      if (current.depth >= 4) continue;

      const outgoing = allEdges.filter((e) => e.fromNodeId === current.nodeId);
      if (outgoing.length === 0 && current.path.length > 1) {
        chains.push(current.path);
      }

      for (const edge of outgoing) {
        collectedEdges.push(edge);
        if (!visitedNodes.has(edge.toNodeId)) {
          visitedNodes.set(edge.toNodeId, edge.toNode);
          queue.push({
            nodeId: edge.toNodeId,
            path: [...current.path, `--(${edge.edgeType})-->`, edge.toNode.label],
            depth: current.depth + 1,
          });
        } else {
          chains.push([...current.path, `--(${edge.edgeType})-->`, edge.toNode.label]);
        }
      }
    }

    return {
      root: startNode,
      nodes: Array.from(visitedNodes.values()),
      edges: collectedEdges,
      chains,
    };
  }
}

export const eventGraphService = new EventGraphService();
