import { describe, expect, it } from 'vitest';
import {
  isValidCommunityTopic,
  isValidHelpRequestKind,
  isValidProductStage,
} from '../communityTypes.js';
import {
  COMMUNITY_TOPIC_LABELS,
  COMMUNITY_TOPICS,
  HELP_REQUEST_KIND_LABELS,
  HELP_REQUEST_KINDS,
  MAX_TOPICS_PER_KIND,
  PRODUCT_STAGE_LABELS,
  PRODUCT_STAGES,
  STORE_PRESENTATION_LONG_MAX,
  STORE_PRESENTATION_PARTNERSHIP_MAX,
} from '../constants.js';

describe('community constants and type guards', () => {
  it('defines all 10 community topics with pt-BR labels', () => {
    expect(COMMUNITY_TOPICS).toEqual([
      'marketing',
      'vendas',
      'seguranca',
      'produto',
      'codigo',
      'design',
      'juridico',
      'financas',
      'parcerias',
      'outros',
    ]);
    expect(COMMUNITY_TOPICS).toHaveLength(10);
    expect(Object.keys(COMMUNITY_TOPIC_LABELS)).toEqual([...COMMUNITY_TOPICS]);
    for (const topic of COMMUNITY_TOPICS) {
      expect(COMMUNITY_TOPIC_LABELS[topic]).toBeTruthy();
      expect(COMMUNITY_TOPIC_LABELS[topic].trim()).toBe(COMMUNITY_TOPIC_LABELS[topic]);
    }
    expect(COMMUNITY_TOPIC_LABELS.seguranca).toBe('Segurança');
    expect(COMMUNITY_TOPIC_LABELS.codigo).toBe('Código');
    expect(COMMUNITY_TOPIC_LABELS.juridico).toBe('Jurídico');
    expect(COMMUNITY_TOPIC_LABELS.financas).toBe('Finanças');
  });

  it('defines all 4 help request kinds with pt-BR labels', () => {
    expect(HELP_REQUEST_KINDS).toEqual(['duvida', 'feedback', 'parceria', 'procurando']);
    expect(HELP_REQUEST_KINDS).toHaveLength(4);
    expect(Object.keys(HELP_REQUEST_KIND_LABELS)).toEqual([...HELP_REQUEST_KINDS]);
    expect(HELP_REQUEST_KIND_LABELS).toEqual({
      duvida: 'Dúvida',
      feedback: 'Feedback',
      parceria: 'Parceria',
      procurando: 'Procurando',
    });
  });

  it('defines all 5 product stages with pt-BR labels', () => {
    expect(PRODUCT_STAGES).toEqual(['ideia', 'mvp', 'beta', 'producao', 'escala']);
    expect(PRODUCT_STAGES).toHaveLength(5);
    expect(Object.keys(PRODUCT_STAGE_LABELS)).toEqual([...PRODUCT_STAGES]);
    expect(PRODUCT_STAGE_LABELS).toEqual({
      ideia: 'Ideia',
      mvp: 'MVP',
      beta: 'Beta',
      producao: 'Em produção',
      escala: 'Em escala',
    });
  });

  it('sets expected topic and store presentation limits', () => {
    expect(MAX_TOPICS_PER_KIND).toBe(3);
    expect(STORE_PRESENTATION_LONG_MAX).toBe(400);
    expect(STORE_PRESENTATION_PARTNERSHIP_MAX).toBe(300);
  });

  it('validates community topics with isValidCommunityTopic', () => {
    for (const topic of COMMUNITY_TOPICS) {
      expect(isValidCommunityTopic(topic)).toBe(true);
    }
    for (const invalid of [
      '',
      'Marketing',
      'segurança',
      ' marketing',
      'ia',
      'unknown',
      'toString',
      '__proto__',
    ]) {
      expect(isValidCommunityTopic(invalid)).toBe(false);
    }
  });

  it('validates help request kinds with isValidHelpRequestKind', () => {
    for (const kind of HELP_REQUEST_KINDS) {
      expect(isValidHelpRequestKind(kind)).toBe(true);
    }
    for (const invalid of ['', 'Duvida', 'dúvida', 'ajuda', 'feedback ', 'constructor']) {
      expect(isValidHelpRequestKind(invalid)).toBe(false);
    }
  });

  it('validates product stages with isValidProductStage', () => {
    for (const stage of PRODUCT_STAGES) {
      expect(isValidProductStage(stage)).toBe(true);
    }
    for (const invalid of ['', 'MVP', 'produção', 'launch', ' escala', 'valueOf']) {
      expect(isValidProductStage(invalid)).toBe(false);
    }
  });
});
