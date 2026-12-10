import 'dotenv/config';
import bcrypt from 'bcryptjs';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

export async function seedDatabase(client: PrismaClient = prisma) {
  if ((process.env.DATABASE_URL || 'file:./dev.db').startsWith('file:')) {
    await client.$executeRawUnsafe('PRAGMA foreign_keys = ON;');
  }

  const passwordHash = await bcrypt.hash('AuraPass123!', 10);

  const usersData = [
    {
      email: 'citizen@aura.local',
      name: 'Maya Lin (Citizen)',
      role: 'CITIZEN',
      phone: '+1-555-0101',
    },
    {
      email: 'citizen2@aura.local',
      name: 'Arjun Patel (Citizen)',
      role: 'CITIZEN',
      phone: '+1-555-0102',
    },
    {
      email: 'guest-sos@aura.local',
      name: 'Public Emergency SOS Reporter',
      role: 'CITIZEN',
      phone: null,
    },
    {
      email: 'operator@aura.local',
      name: 'Elena Vance (Command Operator)',
      role: 'OPERATOR',
      phone: '+1-555-0201',
    },
    {
      email: 'dispatcher@aura.local',
      name: 'Marcus Cole (Lead Dispatcher)',
      role: 'DISPATCHER',
      phone: '+1-555-0301',
    },
    {
      email: 'responder1@aura.local',
      name: 'Unit Alpha-1 (Swift Water & Rescue)',
      role: 'FIELD_RESPONDER',
      phone: '+1-555-0401',
      unitCode: 'RES-BOAT-01',
    },
    {
      email: 'responder2@aura.local',
      name: 'Unit Medic-2 (Rapid Ambulance)',
      role: 'FIELD_RESPONDER',
      phone: '+1-555-0402',
      unitCode: 'RES-MED-02',
    },
    {
      email: 'responder3@aura.local',
      name: 'Unit Utility-3 (Road & Power Crew)',
      role: 'FIELD_RESPONDER',
      phone: '+1-555-0403',
      unitCode: 'RES-UTIL-03',
    },
    {
      email: 'responder4@aura.local',
      name: 'Unit Fire-4 (Heavy Fire & Rescue Engine)',
      role: 'FIELD_RESPONDER',
      phone: '+1-555-0404',
      unitCode: 'RES-FIRE-04',
    },
    {
      email: 'admin@aura.local',
      name: 'AURA System Administrator',
      role: 'ADMIN',
      phone: '+1-555-0001',
    },
  ];

  const usersByEmail: Record<string, { id: string; email: string; role: string }> = {};
  for (const u of usersData) {
    const user = await client.user.upsert({
      where: { email: u.email },
      update: { name: u.name, role: u.role, phone: u.phone, unitCode: u.unitCode ?? null },
      create: {
        email: u.email,
        passwordHash,
        name: u.name,
        role: u.role,
        phone: u.phone,
        unitCode: u.unitCode ?? null,
        status: 'ACTIVE',
        source: 'SEED',
      },
    });
    usersByEmail[u.email] = user;
  }

  // City Topology Coordinates (approx metro grid around 37.7749, -122.4194)
  // Intersections:
  // N1 (West Hub / Depot)      37.770, -122.430
  // N2 (Riverfront Lowlands)   37.774, -122.422
  // N3 (Central Crossing)      37.775, -122.415
  // N4 (Civic Plaza)           37.781, -122.420
  // N5 (North Ridge Bypass)    37.785, -122.412
  // N6 (East Medical District) 37.777, -122.404
  // N7 (South Harbor)          37.767, -122.414
  // N8 (Highland Shelter)      37.782, -122.402

  const facilitiesData = [
    {
      code: 'HOSPITAL_03',
      name: 'Metro General Hospital',
      facilityType: 'HOSPITAL',
      latitude: 37.777,
      longitude: -122.404,
      nearestNode: 'N6',
      capacity: 450,
    },
    {
      code: 'SHELTER_01',
      name: 'Highland Community Shelter',
      facilityType: 'SHELTER',
      latitude: 37.782,
      longitude: -122.402,
      nearestNode: 'N8',
      capacity: 600,
    },
    {
      code: 'DEPOT_01',
      name: 'West Emergency Operations Depot',
      facilityType: 'DEPOT',
      latitude: 37.770,
      longitude: -122.430,
      nearestNode: 'N1',
      capacity: 50,
    },
    {
      code: 'CIVIC_01',
      name: 'Central Civic Substation & Command',
      facilityType: 'INFRASTRUCTURE',
      latitude: 37.781,
      longitude: -122.420,
      nearestNode: 'N4',
      capacity: 120,
    },
  ];

  const facilitiesByCode: Record<string, { id: string; code: string; name: string }> = {};
  for (const f of facilitiesData) {
    const fac = await client.facility.upsert({
      where: { code: f.code },
      update: {
        name: f.name,
        facilityType: f.facilityType,
        latitude: f.latitude,
        longitude: f.longitude,
        nearestNode: f.nearestNode,
        capacity: f.capacity,
      },
      create: {
        ...f,
        status: 'OPERATIONAL',
        source: 'SEED',
      },
    });
    facilitiesByCode[f.code] = fac;
  }

  // Bidirectional road segments (each pair is explicitly represented for directed/undirected traversal)
  const baseSegments = [
    { code: 'ROAD_101', name: 'Westbound Depot Ave', from: 'N1', to: 'N2', fromLat: 37.770, fromLng: -122.430, toLat: 37.774, toLng: -122.422, dist: 0.9, mins: 2.5 },
    { code: 'ROAD_102', name: 'Westbound Depot Ave (Rev)', from: 'N2', to: 'N1', fromLat: 37.774, fromLng: -122.422, toLat: 37.770, toLng: -122.430, dist: 0.9, mins: 2.5 },
    { code: 'ROAD_104', name: 'Riverfront Arterial Hwy', from: 'N2', to: 'N3', fromLat: 37.774, fromLng: -122.422, toLat: 37.775, toLng: -122.415, dist: 0.7, mins: 1.8 },
    { code: 'ROAD_104_REV', name: 'Riverfront Arterial Hwy (Rev)', from: 'N3', to: 'N2', fromLat: 37.775, fromLng: -122.415, toLat: 37.774, toLng: -122.422, dist: 0.7, mins: 1.8 },
    { code: 'ROUTE_21', name: 'Medical Express Corridor', from: 'N3', to: 'N6', fromLat: 37.775, fromLng: -122.415, toLat: 37.777, toLng: -122.404, dist: 1.1, mins: 2.2 },
    { code: 'ROUTE_21_REV', name: 'Medical Express Corridor (Rev)', from: 'N6', to: 'N3', fromLat: 37.777, fromLng: -122.404, toLat: 37.775, toLng: -122.415, dist: 1.1, mins: 2.2 },
    { code: 'ROAD_201', name: 'Civic North Link', from: 'N1', to: 'N4', fromLat: 37.770, fromLng: -122.430, toLat: 37.781, toLng: -122.420, dist: 1.6, mins: 4.0 },
    { code: 'ROAD_201_REV', name: 'Civic North Link (Rev)', from: 'N4', to: 'N1', fromLat: 37.781, fromLng: -122.420, toLat: 37.770, toLng: -122.430, dist: 1.6, mins: 4.0 },
    { code: 'ROAD_202', name: 'Civic Plaza Blvd', from: 'N2', to: 'N4', fromLat: 37.774, fromLng: -122.422, toLat: 37.781, toLng: -122.420, dist: 0.8, mins: 2.4 },
    { code: 'ROAD_202_REV', name: 'Civic Plaza Blvd (Rev)', from: 'N4', to: 'N2', fromLat: 37.781, fromLng: -122.420, toLat: 37.774, toLng: -122.422, dist: 0.8, mins: 2.4 },
    { code: 'ROAD_203', name: 'North Ridge Bypass', from: 'N4', to: 'N5', fromLat: 37.781, fromLng: -122.420, toLat: 37.785, toLng: -122.412, dist: 0.9, mins: 2.5 },
    { code: 'ROAD_203_REV', name: 'North Ridge Bypass (Rev)', from: 'N5', to: 'N4', fromLat: 37.785, fromLng: -122.412, toLat: 37.781, toLng: -122.420, dist: 0.9, mins: 2.5 },
    { code: 'ROAD_204', name: 'Ridge-to-Medical Connector', from: 'N5', to: 'N6', fromLat: 37.785, fromLng: -122.412, toLat: 37.777, toLng: -122.404, dist: 1.2, mins: 3.1 },
    { code: 'ROAD_204_REV', name: 'Ridge-to-Medical Connector (Rev)', from: 'N6', to: 'N5', fromLat: 37.777, fromLng: -122.404, toLat: 37.785, toLng: -122.412, dist: 1.2, mins: 3.1 },
    { code: 'ROAD_205', name: 'Highland Shelter Parkway', from: 'N5', to: 'N8', fromLat: 37.785, fromLng: -122.412, toLat: 37.782, toLng: -122.402, dist: 1.0, mins: 2.6 },
    { code: 'ROAD_205_REV', name: 'Highland Shelter Parkway (Rev)', from: 'N8', to: 'N5', fromLat: 37.782, fromLng: -122.402, toLat: 37.785, toLng: -122.412, dist: 1.0, mins: 2.6 },
    { code: 'ROAD_206', name: 'Hospital-Shelter Link', from: 'N6', to: 'N8', fromLat: 37.777, fromLng: -122.404, toLat: 37.782, toLng: -122.402, dist: 0.6, mins: 1.5 },
    { code: 'ROAD_206_REV', name: 'Hospital-Shelter Link (Rev)', from: 'N8', to: 'N6', fromLat: 37.782, fromLng: -122.402, toLat: 37.777, toLng: -122.404, dist: 0.6, mins: 1.5 },
    { code: 'ROAD_301', name: 'Harbor Southern Detour', from: 'N1', to: 'N7', fromLat: 37.770, fromLng: -122.430, toLat: 37.767, toLng: -122.414, dist: 1.5, mins: 4.5 },
    { code: 'ROAD_301_REV', name: 'Harbor Southern Detour (Rev)', from: 'N7', to: 'N1', fromLat: 37.767, fromLng: -122.414, toLat: 37.770, toLng: -122.430, dist: 1.5, mins: 4.5 },
    { code: 'ROAD_302', name: 'Harbor-Central Feeder', from: 'N7', to: 'N3', fromLat: 37.767, fromLng: -122.414, toLat: 37.775, toLng: -122.415, dist: 0.9, mins: 2.7 },
    { code: 'ROAD_302_REV', name: 'Harbor-Central Feeder (Rev)', from: 'N3', to: 'N7', fromLat: 37.775, fromLng: -122.415, toLat: 37.767, toLng: -122.414, dist: 0.9, mins: 2.7 },
    { code: 'ROAD_303', name: 'Harbor-Medical East Detour', from: 'N7', to: 'N6', fromLat: 37.767, fromLng: -122.414, toLat: 37.777, toLng: -122.404, dist: 1.7, mins: 4.8 },
    { code: 'ROAD_303_REV', name: 'Harbor-Medical East Detour (Rev)', from: 'N6', to: 'N7', fromLat: 37.777, fromLng: -122.404, toLat: 37.767, toLng: -122.414, dist: 1.7, mins: 4.8 },
  ];

  const roadsByCode: Record<string, { id: string; code: string; name: string; fromNodeCode: string; toNodeCode: string }> = {};
  for (const seg of baseSegments) {
    const road = await client.roadSegment.upsert({
      where: { code: seg.code },
      update: {
        name: seg.name,
        fromNodeCode: seg.from,
        toNodeCode: seg.to,
        fromLat: seg.fromLat,
        fromLng: seg.fromLng,
        toLat: seg.toLat,
        toLng: seg.toLng,
        distanceKm: seg.dist,
        baseTravelMinutes: seg.mins,
      },
      create: {
        code: seg.code,
        name: seg.name,
        fromNodeCode: seg.from,
        toNodeCode: seg.to,
        fromLat: seg.fromLat,
        fromLng: seg.fromLng,
        toLat: seg.toLat,
        toLng: seg.toLng,
        distanceKm: seg.dist,
        baseTravelMinutes: seg.mins,
        trafficFactor: 1.0,
        condition: 'GOOD',
        accessibility: 'FULL',
        closureStatus: 'OPEN',
        status: 'ACTIVE',
        source: 'SEED',
      },
    });
    roadsByCode[seg.code] = road;
  }

  const resourcesData = [
    {
      code: 'RES-BOAT-01',
      name: 'Swift-Water Rescue Boat Alpha-1',
      resourceType: 'RESCUE_BOAT',
      capabilities: ['FLOOD', 'WATER_RESCUE', 'EVACUATION'],
      latitude: 37.770,
      longitude: -122.430,
      nearestNode: 'N1',
      facilityId: facilitiesByCode['DEPOT_01'].id,
      assignedTeamUserId: usersByEmail['responder1@aura.local'].id,
    },
    {
      code: 'RES-MED-02',
      name: 'Rapid Response Ambulance Medic-2',
      resourceType: 'AMBULANCE',
      capabilities: ['MEDICAL', 'ACCIDENT', 'FLOOD', 'EVACUATION', 'TRAUMA'],
      latitude: 37.777,
      longitude: -122.404,
      nearestNode: 'N6',
      facilityId: facilitiesByCode['HOSPITAL_03'].id,
      assignedTeamUserId: usersByEmail['responder2@aura.local'].id,
    },
    {
      code: 'RES-UTIL-03',
      name: 'Heavy Infrastructure & Pump Crew Utility-3',
      resourceType: 'UTILITY_CREW',
      capabilities: ['FLOOD', 'ROAD_COLLAPSE', 'POWER_OUTAGE', 'LANDSLIDE', 'CIVIC_INFRASTRUCTURE', 'DEBRIS_CLEARING'],
      latitude: 37.781,
      longitude: -122.420,
      nearestNode: 'N4',
      facilityId: facilitiesByCode['CIVIC_01'].id,
      assignedTeamUserId: usersByEmail['responder3@aura.local'].id,
    },
    {
      code: 'RES-FIRE-04',
      name: 'Heavy Fire & Extrication Engine Fire-4',
      resourceType: 'FIRE_ENGINE',
      capabilities: ['FIRE', 'ACCIDENT', 'EVACUATION', 'TRAUMA', 'RESCUE'],
      latitude: 37.770,
      longitude: -122.430,
      nearestNode: 'N1',
      facilityId: facilitiesByCode['DEPOT_01'].id,
      assignedTeamUserId: usersByEmail['responder4@aura.local'].id,
    },
  ];

  const resourcesByCode: Record<string, { id: string; code: string; name: string }> = {};
  for (const r of resourcesData) {
    const res = await client.resource.upsert({
      where: { code: r.code },
      update: {
        name: r.name,
        resourceType: r.resourceType,
        capabilitiesJson: JSON.stringify(r.capabilities),
        latitude: r.latitude,
        longitude: r.longitude,
        nearestNode: r.nearestNode,
        facilityId: r.facilityId,
        assignedTeamUserId: r.assignedTeamUserId,
      },
      create: {
        code: r.code,
        name: r.name,
        resourceType: r.resourceType,
        capabilitiesJson: JSON.stringify(r.capabilities),
        status: 'AVAILABLE',
        latitude: r.latitude,
        longitude: r.longitude,
        nearestNode: r.nearestNode,
        facilityId: r.facilityId,
        assignedTeamUserId: r.assignedTeamUserId,
        source: 'SEED',
      },
    });
    resourcesByCode[r.code] = res;
  }

  // Seed baseline Event Graph nodes & structural edges
  const graphNodesByKey: Record<string, { id: string }> = {};

  for (const f of Object.values(facilitiesByCode)) {
    const fullFac = facilitiesData.find((item) => item.code === f.code)!;
    const nodeType =
      fullFac.facilityType === 'HOSPITAL'
        ? 'HOSPITAL'
        : fullFac.facilityType === 'SHELTER'
          ? 'SHELTER'
          : fullFac.facilityType === 'DEPOT'
            ? 'CIVIC_SERVICE'
            : 'INFRASTRUCTURE';
    const node = await client.eventGraphNode.upsert({
      where: { nodeKey: `FACILITY:${f.code}` },
      update: { label: f.name, nodeType, entityId: f.id },
      create: {
        nodeKey: `FACILITY:${f.code}`,
        nodeType,
        entityId: f.id,
        label: f.name,
        status: 'OPERATIONAL',
        metadataJson: JSON.stringify({ code: f.code, nearestNode: fullFac.nearestNode }),
        source: 'SEED',
      },
    });
    graphNodesByKey[`FACILITY:${f.code}`] = node;
  }

  for (const r of Object.values(roadsByCode)) {
    if (r.code.endsWith('_REV')) continue; // Keep primary canonical road nodes concise
    const node = await client.eventGraphNode.upsert({
      where: { nodeKey: `ROAD:${r.code}` },
      update: { label: `${r.code} (${r.name})`, entityId: r.id },
      create: {
        nodeKey: `ROAD:${r.code}`,
        nodeType: 'ROAD',
        entityId: r.id,
        label: `${r.code} (${r.name})`,
        status: 'OPEN',
        metadataJson: JSON.stringify({ from: r.fromNodeCode, to: r.toNodeCode }),
        source: 'SEED',
      },
    });
    graphNodesByKey[`ROAD:${r.code}`] = node;
  }

  for (const res of Object.values(resourcesByCode)) {
    const node = await client.eventGraphNode.upsert({
      where: { nodeKey: `RESOURCE:${res.code}` },
      update: { label: res.name, entityId: res.id },
      create: {
        nodeKey: `RESOURCE:${res.code}`,
        nodeType: 'RESOURCE',
        entityId: res.id,
        label: res.name,
        status: 'AVAILABLE',
        metadataJson: JSON.stringify({ code: res.code }),
        source: 'SEED',
      },
    });
    graphNodesByKey[`RESOURCE:${res.code}`] = node;
  }

  // Baseline infrastructure connectivity edges
  const structuralEdges = [
    { from: 'ROAD:ROAD_104', to: 'ROAD:ROUTE_21', type: 'CONNECTED_TO', evidence: 'Riverfront Arterial feeds Medical Express Corridor (N2->N3->N6)' },
    { from: 'ROAD:ROUTE_21', to: 'FACILITY:HOSPITAL_03', type: 'SERVES', evidence: 'Primary emergency access route to Metro General Hospital' },
    { from: 'ROAD:ROAD_206', to: 'FACILITY:SHELTER_01', type: 'SERVES', evidence: 'Hospital-Shelter Link connects medical hub to Highland Shelter' },
    { from: 'ROAD:ROAD_205', to: 'FACILITY:SHELTER_01', type: 'SERVES', evidence: 'Highland Shelter Parkway serves Highland Shelter' },
    { from: 'ROAD:ROAD_202', to: 'FACILITY:CIVIC_01', type: 'SERVES', evidence: 'Civic Plaza Blvd serves Central Civic Substation' },
    { from: 'ROAD:ROAD_101', to: 'ROAD:ROAD_104', type: 'CONNECTED_TO', evidence: 'Westbound Depot Ave feeds Riverfront Arterial' },
    { from: 'RESOURCE:RES-BOAT-01', to: 'FACILITY:DEPOT_01', type: 'LOCATED_NEAR', evidence: 'Stationed at West Emergency Depot' },
    { from: 'RESOURCE:RES-MED-02', to: 'FACILITY:HOSPITAL_03', type: 'LOCATED_NEAR', evidence: 'Stationed at Metro General Hospital' },
    { from: 'RESOURCE:RES-UTIL-03', to: 'FACILITY:CIVIC_01', type: 'LOCATED_NEAR', evidence: 'Stationed at Central Civic Substation' },
    { from: 'RESOURCE:RES-FIRE-04', to: 'FACILITY:DEPOT_01', type: 'LOCATED_NEAR', evidence: 'Stationed at West Emergency Depot' },
  ];

  for (const edge of structuralEdges) {
    const fromNode = graphNodesByKey[edge.from];
    const toNode = graphNodesByKey[edge.to];
    if (!fromNode || !toNode) continue;
    await client.eventGraphEdge.upsert({
      where: {
        fromNodeId_toNodeId_edgeType: {
          fromNodeId: fromNode.id,
          toNodeId: toNode.id,
          edgeType: edge.type,
        },
      },
      update: { evidence: edge.evidence, status: 'ACTIVE' },
      create: {
        fromNodeId: fromNode.id,
        toNodeId: toNode.id,
        edgeType: edge.type,
        weight: 1.0,
        confidence: 1.0,
        status: 'ACTIVE',
        evidence: edge.evidence,
        source: 'SEED',
      },
    });
  }

  return { usersByEmail, facilitiesByCode, roadsByCode, resourcesByCode };
}

if (require.main === module) {
  seedDatabase()
    .then(() => {
      console.log('AURA seed completed successfully.');
      process.exit(0);
    })
    .catch((err) => {
      console.error('Seed failed:', err);
      process.exit(1);
    })
    .finally(async () => {
      await prisma.$disconnect();
    });
}
