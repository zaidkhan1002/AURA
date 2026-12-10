import { env } from '../config/env';
import { logger } from '../config/logger';

export interface AIAnalyzeRequest {
  incidentId: string;
  category: string;
  description: string;
  severity: string;
  latitude: number;
  longitude: number;
  reportedAt: string;
}

export interface AIAnalyzeResponse {
  incidentId: string;
  predictedCategory: string;
  predictedSeverity: string;
  confidence: number;
  needsHumanVerification: boolean;
  extractedEntities: {
    hazards: string[];
    infrastructureMentions: string[];
    urgencyIndicators: string[];
    roadObstructionLikely: boolean;
  };
  summary: string;
  modelVersion: string;
}

export interface AIDuplicateCandidateInput {
  incidentId: string;
  category: string;
  description: string;
  latitude: number;
  longitude: number;
  reportedAt: string;
}

export interface AIDuplicateMatch {
  candidateIncidentId: string;
  similarityScore: number;
  spatialDistanceKm: number;
  timeDeltaMinutes: number;
  textSimilarity: number;
  categoryMatch: boolean;
  sharedInfrastructure: string[];
  reason: string;
}

export class AIServiceClient {
  private customBaseUrl?: string;
  private consecutiveFailures = 0;
  private circuitOpenUntil = 0;

  constructor(baseUrl?: string) {
    this.customBaseUrl = baseUrl;
  }

  private getBaseUrl(): string {
    const raw = this.customBaseUrl || process.env.AI_SERVICE_URL || env.aiServiceUrl;
    const withProtocol =
      raw.startsWith('http://') || raw.startsWith('https://') ? raw : `http://${raw}`;
    return withProtocol.endsWith('/') ? withProtocol : `${withProtocol}/`;
  }

  private buildEndpointUrl(relativePath: string): string {
    return new URL(relativePath.replace(/^\//, ''), this.getBaseUrl()).toString();
  }

  private get requestTimeoutMs(): number {
    return process.env.NODE_ENV === 'test' ? 1500 : 3500;
  }

  setBaseUrl(url?: string) {
    this.customBaseUrl = url;
    this.consecutiveFailures = 0;
    this.circuitOpenUntil = 0;
  }

  private isCircuitOpen(): boolean {
    return Date.now() < this.circuitOpenUntil;
  }

  private recordSuccess() {
    this.consecutiveFailures = 0;
    this.circuitOpenUntil = 0;
  }

  private recordFailure() {
    this.consecutiveFailures += 1;
    if (this.consecutiveFailures >= 2) {
      this.circuitOpenUntil = Date.now() + 10_000; // 10s fast-fail cooldown under load
    }
  }

  async checkHealth(): Promise<{ available: boolean; status?: string }> {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), this.requestTimeoutMs);
      const res = await fetch(this.buildEndpointUrl('ai/v1/health'), {
        signal: controller.signal,
      });
      clearTimeout(timer);
      if (!res.ok) return { available: false };
      return { available: true, status: 'UP' };
    } catch {
      return { available: false };
    }
  }

  async analyzeIncident(payload: AIAnalyzeRequest): Promise<AIAnalyzeResponse | null> {
    if (this.isCircuitOpen()) return null;
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), this.requestTimeoutMs);
      const res = await fetch(this.buildEndpointUrl('ai/v1/analyze'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
      clearTimeout(timer);

      if (!res.ok) {
        this.recordFailure();
        logger.warn('Python AI service returned non-OK status on analyze', { status: res.status });
        return null;
      }
      this.recordSuccess();
      return (await res.json()) as AIAnalyzeResponse;
    } catch (err) {
      this.recordFailure();
      logger.warn('Python AI service unavailable during analyze; degrading gracefully', {
        incidentId: payload.incidentId,
        error: err instanceof Error ? err.message : String(err),
      });
      return null;
    }
  }

  async detectDuplicates(
    targetIncident: AIDuplicateCandidateInput,
    candidateIncidents: AIDuplicateCandidateInput[],
    nearbyInfrastructure: Array<{ code: string; name: string; latitude: number; longitude: number }>
  ): Promise<AIDuplicateMatch[] | null> {
    if (this.isCircuitOpen()) return null;
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), this.requestTimeoutMs);
      const res = await fetch(this.buildEndpointUrl('ai/v1/duplicates'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          targetIncident,
          candidateIncidents,
          nearbyInfrastructure,
        }),
        signal: controller.signal,
      });
      clearTimeout(timer);

      if (!res.ok) {
        this.recordFailure();
        logger.warn('Python AI service returned non-OK status on duplicates', { status: res.status });
        return null;
      }
      this.recordSuccess();
      const data = (await res.json()) as { matches: AIDuplicateMatch[] };
      return data.matches || [];
    } catch (err) {
      this.recordFailure();
      logger.warn('Python AI service unavailable during duplicate detection', {
        incidentId: targetIncident.incidentId,
        error: err instanceof Error ? err.message : String(err),
      });
      return null;
    }
  }
}

export const aiServiceClient = new AIServiceClient();
