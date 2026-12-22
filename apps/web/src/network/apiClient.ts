import {
  DEMO_STORE_SEEDS,
  type HealthResponse,
  type PublicStoreDetail,
  type PublicStoreSummary,
  type ReportTargetType,
} from '@saas-town/shared';

export interface CreateReportInput {
  reporterKey: string;
  targetType: ReportTargetType;
  targetId: string;
  contextSnapshot: string;
  reason: string;
}

export interface CreateReportResponse {
  id: string;
  createdAt: string;
}

export function buildDemoFallbackStores(): PublicStoreSummary[] {
  return DEMO_STORE_SEEDS.map((seed) => ({
    slug: seed.slug,
    name: seed.name,
    tagline: seed.tagline,
    description: seed.description,
    highlights: [...seed.highlights],
    streetId: seed.streetId,
    streetName: seed.streetName,
    lotIndex: seed.lotIndex,
    category: seed.category,
    websiteUrl: seed.websiteUrl,
    demoUrl: seed.demoUrl,
    accentColor: seed.accentColor,
    isDemo: seed.isDemo,
    couponDescription: seed.couponDescription,
    hasInterior: seed.hasInterior,
  }));
}

export async function fetchHealth(signal?: AbortSignal): Promise<HealthResponse> {
  const response = await fetch('/api/health', { signal });
  if (!response.ok) {
    throw new Error(`Falha ao consultar /api/health (HTTP ${response.status})`);
  }
  return (await response.json()) as HealthResponse;
}

export async function fetchPublicStores(
  filters?: { q?: string; streetId?: string },
  signal?: AbortSignal,
): Promise<PublicStoreSummary[]> {
  const params = new URLSearchParams();
  if (filters?.q?.trim()) {
    params.set('q', filters.q.trim());
  }
  if (filters?.streetId?.trim()) {
    params.set('streetId', filters.streetId.trim());
  }
  const query = params.toString();
  const url = query ? `/api/stores?${query}` : '/api/stores';

  const response = await fetch(url, { signal });
  if (!response.ok) {
    throw new Error(`Falha ao listar lojas (HTTP ${response.status})`);
  }

  const data = (await response.json()) as PublicStoreSummary[] | { stores: PublicStoreSummary[] };
  return Array.isArray(data) ? data : data.stores;
}

export async function fetchPublicStoreBySlug(
  slug: string,
  signal?: AbortSignal,
): Promise<PublicStoreDetail | null> {
  const response = await fetch(`/api/stores/${encodeURIComponent(slug)}`, { signal });
  if (response.status === 404) {
    return null;
  }
  if (!response.ok) {
    throw new Error(`Falha ao carregar loja "${slug}" (HTTP ${response.status})`);
  }

  const data = (await response.json()) as PublicStoreDetail | { store: PublicStoreDetail };
  return 'store' in data ? data.store : data;
}

function extractBlockedKeys(payload: unknown): string[] {
  if (Array.isArray(payload)) {
    return payload.filter((item): item is string => typeof item === 'string');
  }
  if (payload && typeof payload === 'object') {
    const obj = payload as Record<string, unknown>;
    const list = obj.blockedKeys ?? obj.blockedActorKeys ?? obj.blocks;
    if (Array.isArray(list)) {
      return list.filter((item): item is string => typeof item === 'string');
    }
  }
  return [];
}

export async function fetchBlocks(actorKey: string, signal?: AbortSignal): Promise<string[]> {
  const response = await fetch(`/api/blocks?actorKey=${encodeURIComponent(actorKey)}`, { signal });
  if (!response.ok) {
    throw new Error(`Falha ao consultar bloqueios (HTTP ${response.status})`);
  }
  const data: unknown = await response.json();
  return extractBlockedKeys(data);
}

export async function createBlock(blockerKey: string, blockedKey: string): Promise<string[]> {
  const response = await fetch('/api/blocks', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ blockerKey, blockedKey }),
  });
  if (!response.ok) {
    throw new Error(`Não foi possível bloquear o usuário (HTTP ${response.status})`);
  }
  const data: unknown = await response.json();
  return extractBlockedKeys(data);
}

export async function deleteBlock(blockerKey: string, blockedKey: string): Promise<string[]> {
  const response = await fetch('/api/blocks', {
    method: 'DELETE',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ blockerKey, blockedKey }),
  });
  if (!response.ok) {
    throw new Error(`Não foi possível desbloquear o usuário (HTTP ${response.status})`);
  }
  const data: unknown = await response.json();
  return extractBlockedKeys(data);
}

export async function createReport(input: CreateReportInput): Promise<CreateReportResponse> {
  const response = await fetch('/api/reports', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  if (!response.ok) {
    throw new Error(`Não foi possível enviar a denúncia (HTTP ${response.status})`);
  }
  const data = (await response.json()) as CreateReportResponse | { report: CreateReportResponse };
  return 'report' in data ? data.report : data;
}
