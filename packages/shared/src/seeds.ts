import { STREET_1_ID, STREET_1_NAME, STREET_2_ID, STREET_2_NAME } from './constants.js';
import type { DemoStoreSeed } from './types.js';

/**
 * Seeds de demonstração em pt-BR (Regra 7).
 * Todas as lojas seed são explicitamente marcadas como `isDemo: true`,
 * não captam leads e nunca expõem `coupon_code` em DTOs públicos (Regra 3).
 */
export const DEMO_STORE_SEEDS: readonly DemoStoreSeed[] = [
  {
    slug: 'flowcrm',
    name: 'FlowCRM',
    tagline: 'Pipeline comercial simples para equipes SaaS em crescimento.',
    description:
      'Loja demonstração: organize contatos, automatize follow-ups e acompanhe conversões em um único quadro visual.',
    streetId: STREET_1_ID,
    streetName: STREET_1_NAME,
    lotIndex: 0,
    category: 'CRM',
    websiteUrl: 'https://example.com/flowcrm-demo',
    accentColor: '#3b82f6',
    isDemo: true,
    couponDescription: 'Benefício ilustrativo indisponível em loja demonstração.',
  },
  {
    slug: 'mailspark',
    name: 'MailSpark',
    tagline: 'Automação de e-mail transacional e campanhas de onboarding.',
    description:
      'Loja demonstração: dispare sequências inteligentes para ativar novos usuários sem depender de planilhas.',
    streetId: STREET_1_ID,
    streetName: STREET_1_NAME,
    lotIndex: 2,
    category: 'E-mail Marketing',
    websiteUrl: 'https://example.com/mailspark-demo',
    accentColor: '#f97316',
    isDemo: true,
    couponDescription: 'Benefício ilustrativo indisponível em loja demonstração.',
  },
  {
    slug: 'metricpulse',
    name: 'MetricPulse',
    tagline: 'Telemetria de produto, retenção e receita recorrente em tempo real.',
    description:
      'Loja demonstração (prevista para a rua IA & Dados): acompanhe MRR, churn e ativação por coorte.',
    streetId: STREET_2_ID,
    streetName: STREET_2_NAME,
    lotIndex: 0,
    category: 'Analytics',
    websiteUrl: 'https://example.com/metricpulse-demo',
    accentColor: '#10b981',
    isDemo: true,
    couponDescription: null,
  },
  {
    slug: 'syncai',
    name: 'SyncAI',
    tagline: 'Conecte dados de suporte, produto e CRM com resumos por IA.',
    description:
      'Loja demonstração (prevista para a rua IA & Dados): transforme conversas de clientes em insights acionáveis.',
    streetId: STREET_2_ID,
    streetName: STREET_2_NAME,
    lotIndex: 2,
    category: 'IA Aplicada',
    websiteUrl: 'https://example.com/syncai-demo',
    accentColor: '#8b5cf6',
    isDemo: true,
    couponDescription: null,
  },
] as const;
