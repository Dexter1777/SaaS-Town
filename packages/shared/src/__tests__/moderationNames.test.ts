import { describe, expect, it } from 'vitest';
import { DISPLAY_NAME_MAX_LENGTH } from '../constants.js';
import { isReservedDisplayName, sanitizeDisplayName, validateDisplayName } from '../spatialGrid.js';

describe('moderation display name rules', () => {
  const rejectedNames = [
    'Admin',
    'ADMIN',
    'A.d.m.i.n',
    '4dm1n',
    'Admin_01',
    'Ádmin',
    '@dmin',
    'Administrador',
    'Administrator',
    'Moderador',
    'M0derad0r',
    'Moderator',
    'Mod',
    'Mod 2',
    'Mod_01',
    'mod2',
    'm.o.d',
    'Staff',
    'st4ff',
    'Suporte',
    'Support',
    'SaaS Town',
    'SaaS-Town',
    'Equipe',
  ];

  const allowedNames = [
    'Lucas',
    'Ana',
    'Camila',
    'Amanda',
    'Modesto',
    'Modelo',
    'Amodio',
    'Rafael Silva',
    'Visitante',
  ];

  it.each(rejectedNames)('blocks reserved name %j', (name) => {
    expect(isReservedDisplayName(name)).toBe(true);
    expect(validateDisplayName(name)).toEqual({
      ok: false,
      reason: 'Este apelido é reservado pela moderação.',
    });
    expect(sanitizeDisplayName(name)).toBe('Visitante');
  });

  it.each(allowedNames)('allows normal name %j', (name) => {
    expect(isReservedDisplayName(name)).toBe(false);
    expect(validateDisplayName(name)).toEqual({ ok: true, value: name });
    expect(sanitizeDisplayName(name)).toBe(name);
  });

  it('rejects empty names and names exceeding max length', () => {
    expect(validateDisplayName('   ')).toEqual({
      ok: false,
      reason: 'Informe um apelido.',
    });

    const tooLong = 'A'.repeat(DISPLAY_NAME_MAX_LENGTH + 1);
    expect(validateDisplayName(tooLong)).toEqual({
      ok: false,
      reason: `O apelido deve ter no máximo ${DISPLAY_NAME_MAX_LENGTH} caracteres.`,
    });
  });

  it('normalizes whitespace and strips control characters before validating', () => {
    expect(validateDisplayName('  Ana   Clara\u200B  ')).toEqual({
      ok: true,
      value: 'Ana Clara',
    });
    expect(isReservedDisplayName('A\u200Bdmin')).toBe(true);
  });
});
