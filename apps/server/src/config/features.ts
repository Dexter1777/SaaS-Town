import {
  DEFAULT_FEATURE_FLAGS,
  type FeatureFlags,
  IP_HASH_RETENTION_HOURS_DEFAULT,
} from '@saas-town/shared';

export function readFeatureFlags(env: NodeJS.ProcessEnv = process.env): FeatureFlags {
  return {
    streetVoice: env.FEATURE_STREET_VOICE === 'true' || DEFAULT_FEATURE_FLAGS.streetVoice,
    coupons: env.FEATURE_COUPONS === 'true' || DEFAULT_FEATURE_FLAGS.coupons,
    privateLeads: env.FEATURE_PRIVATE_LEADS === 'true' || DEFAULT_FEATURE_FLAGS.privateLeads,
    conversionMetrics:
      env.FEATURE_CONVERSION_METRICS === 'true' || DEFAULT_FEATURE_FLAGS.conversionMetrics,
  };
}

export function resolveFeatureFlags(
  override?: Partial<FeatureFlags>,
  env: NodeJS.ProcessEnv = process.env,
): FeatureFlags {
  const base = readFeatureFlags(env);
  if (!override) {
    return base;
  }
  return {
    streetVoice: override.streetVoice ?? base.streetVoice,
    coupons: override.coupons ?? base.coupons,
    privateLeads: override.privateLeads ?? base.privateLeads,
    conversionMetrics: override.conversionMetrics ?? base.conversionMetrics,
  };
}

export function parseTrustProxy(
  raw: string | undefined = process.env.TRUST_PROXY,
): boolean | string | ((address: string, hop: number) => boolean) {
  const value = raw?.trim();
  if (!value) {
    return false;
  }
  const lower = value.toLowerCase();
  if (lower === 'false' || lower === '0') {
    return false;
  }
  if (lower === 'true') {
    return true;
  }
  if (/^\d+$/.test(lower)) {
    const hops = Number.parseInt(lower, 10);
    return hops > 0 ? (_address: string, hop: number) => hop <= hops : false;
  }
  return value;
}

/**
 * Resolve o IP efetivo do cliente em handshakes Socket.IO respeitando TRUST_PROXY
 * (alinhado ao comportamento do Fastify para evitar que todos compartilhem o IP do proxy).
 */
export function resolveSocketClientIp(
  remoteAddress: string | undefined,
  forwardedForHeader: string | string[] | undefined,
  trustProxyRaw: string | undefined = process.env.TRUST_PROXY,
): string | undefined {
  const fallback = remoteAddress?.trim() || undefined;
  const rawSetting = trustProxyRaw?.trim();
  if (!rawSetting) {
    return fallback;
  }
  const lower = rawSetting.toLowerCase();
  if (lower === 'false' || lower === '0') {
    return fallback;
  }

  const headerValue = Array.isArray(forwardedForHeader)
    ? forwardedForHeader.join(',')
    : forwardedForHeader;
  const hops = (headerValue ?? '')
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean);
  if (hops.length === 0) {
    return fallback;
  }

  if (lower === 'true') {
    return hops[0] ?? fallback;
  }

  if (/^\d+$/.test(lower)) {
    const count = Number.parseInt(lower, 10);
    if (count <= 0) {
      return fallback;
    }
    const targetIndex = Math.max(0, hops.length - count);
    return hops[targetIndex] ?? fallback;
  }

  const trustedList = rawSetting
    .split(',')
    .map((entry) => entry.trim().toLowerCase())
    .filter(Boolean);
  const normalizedRemote = fallback?.toLowerCase() ?? '';
  if (
    trustedList.includes(normalizedRemote) ||
    (normalizedRemote.startsWith('::ffff:') && trustedList.includes(normalizedRemote.slice(7)))
  ) {
    return hops[0] ?? fallback;
  }

  return fallback;
}

export function readIpHashRetentionHours(env: NodeJS.ProcessEnv = process.env): number {
  const raw = env.IP_HASH_RETENTION_HOURS?.trim();
  if (!raw || !/^\d+$/.test(raw)) {
    return IP_HASH_RETENTION_HOURS_DEFAULT;
  }
  const parsed = Number.parseInt(raw, 10);
  return parsed > 0 && parsed <= 24 * 30 ? parsed : IP_HASH_RETENTION_HOURS_DEFAULT;
}

/**
 * Falha rapido no boot de producao se segredo de cookie ou SMTP nao estiverem configurados.
 */
export function assertProductionEnv(env: NodeJS.ProcessEnv = process.env): void {
  if (env.NODE_ENV !== 'production') {
    return;
  }
  const secret = env.COOKIE_SECRET?.trim() ?? '';
  if (secret.length < 32) {
    throw new Error(
      'Configuracao invalida em producao: COOKIE_SECRET obrigatorio com pelo menos 32 caracteres.',
    );
  }
  if (!env.SMTP_HOST?.trim() && env.ALLOW_CONSOLE_EMAIL !== 'true') {
    throw new Error('Configuracao invalida em producao: SMTP_HOST obrigatorio.');
  }
}
