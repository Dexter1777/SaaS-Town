import {
  PHASE1_INTERIOR_STORE_SLUG,
  STREET_1_ID,
  STREET_1_NAME,
  STREET_2_ID,
  STREET_2_NAME,
} from './constants.js';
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
    highlights: [
      'Funil visual em Kanban com automação de follow-up em 1 clique',
      'Integração nativa com WhatsApp e registro automático de interações',
      'Alertas inteligentes de oportunidades paradas no pipeline comercial',
    ],
    streetId: STREET_1_ID,
    streetName: STREET_1_NAME,
    lotIndex: 0,
    category: 'CRM',
    websiteUrl: 'https://example.com/flowcrm-demo',
    demoUrl: 'https://example.com/flowcrm-demo/tour',
    accentColor: '#3b82f6',
    isDemo: true,
    couponDescription: 'Benefício ilustrativo indisponível em loja demonstração.',
    hasInterior: PHASE1_INTERIOR_STORE_SLUG === 'flowcrm',
    facadeStyle: 'brick',
  },
  {
    slug: 'mailspark',
    name: 'MailSpark',
    tagline: 'Automação de e-mail transacional e campanhas de onboarding.',
    description:
      'Loja demonstração: dispare sequências inteligentes para ativar novos usuários sem depender de planilhas.',
    highlights: [
      'Sequências de onboarding disparadas por eventos do produto',
      'Templates responsivos para e-mails transacionais com alta entregabilidade',
      'Métricas em tempo real de abertura, cliques e ativação',
    ],
    streetId: STREET_1_ID,
    streetName: STREET_1_NAME,
    lotIndex: 2,
    category: 'E-mail Marketing',
    websiteUrl: 'https://example.com/mailspark-demo',
    demoUrl: 'https://example.com/mailspark-demo/tour',
    accentColor: '#f97316',
    isDemo: true,
    couponDescription: 'Benefício ilustrativo indisponível em loja demonstração.',
    hasInterior: true,
    facadeStyle: 'brick',
  },
  {
    slug: 'metricpulse',
    name: 'MetricPulse',
    tagline: 'Telemetria de produto, retenção e receita recorrente em tempo real.',
    description: 'Loja demonstração na rua IA & Dados: acompanhe MRR, churn e ativação por coorte.',
    highlights: [
      'Painel unificado de MRR, churn e expansão de receita recorrente',
      'Análise de retenção por coorte para identificar quedas de engajamento',
      'Alertas automáticos de variação em métricas críticas de produto',
    ],
    streetId: STREET_2_ID,
    streetName: STREET_2_NAME,
    lotIndex: 0,
    category: 'Analytics',
    websiteUrl: 'https://example.com/metricpulse-demo',
    demoUrl: null,
    accentColor: '#10b981',
    isDemo: true,
    couponDescription: null,
    hasInterior: true,
    facadeStyle: 'corporate_tower',
  },
  {
    slug: 'syncai',
    name: 'SyncAI',
    tagline: 'Conecte dados de suporte, produto e CRM com resumos por IA.',
    description:
      'Loja demonstração na rua IA & Dados: transforme conversas de clientes em insights acionáveis.',
    highlights: [
      'Resumo automático de tickets de suporte e chamadas comerciais com IA',
      'Sincronização bidirecional entre CRM, helpdesk e dados de uso',
      'Detecção antecipada de risco de cancelamento em contas estratégicas',
    ],
    streetId: STREET_2_ID,
    streetName: STREET_2_NAME,
    lotIndex: 2,
    category: 'IA Aplicada',
    websiteUrl: 'https://example.com/syncai-demo',
    demoUrl: null,
    accentColor: '#8b5cf6',
    isDemo: true,
    couponDescription: null,
    hasInterior: true,
    facadeStyle: 'corporate_tower',
  },
] as const;
