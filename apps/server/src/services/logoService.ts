import { randomUUID } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { LOGO_MAX_BYTES, LOGO_MAX_DIMENSION } from '@saas-town/shared';
import sharp from 'sharp';

export const DEFAULT_UPLOADS_DIR = './data/uploads';
const MAX_INPUT_PIXELS = 16_000_000;

const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

export class LogoValidationError extends Error {
  readonly statusCode: number;

  constructor(message: string, statusCode = 400) {
    super(message);
    this.name = 'LogoValidationError';
    this.statusCode = statusCode;
  }
}

export function getLogosDir(
  uploadsDir: string = process.env.UPLOADS_DIR ?? DEFAULT_UPLOADS_DIR,
): string {
  return resolve(uploadsDir, 'logos');
}

/**
 * Validacao estrita por magic bytes ANTES do sharp (Regra 6).
 * Aceita apenas PNG e WEBP reais; rejeita SVG, XML, HTML, JPEG, GIF etc.
 */
export function detectAllowedImageFormat(buffer: Buffer): 'png' | 'webp' | null {
  if (buffer.length < 12) {
    return null;
  }

  if (buffer.subarray(0, 8).equals(PNG_MAGIC)) {
    return 'png';
  }

  const riffHeader = buffer.subarray(0, 4).toString('ascii');
  const webpHeader = buffer.subarray(8, 12).toString('ascii');
  if (riffHeader === 'RIFF' && webpHeader === 'WEBP') {
    return 'webp';
  }

  return null;
}

export async function processAndSaveLogo(
  buffer: Buffer,
  uploadsDir: string = process.env.UPLOADS_DIR ?? DEFAULT_UPLOADS_DIR,
): Promise<{ filename: string; logoUrl: string; outputPath: string }> {
  if (buffer.length === 0) {
    throw new LogoValidationError('Arquivo de logo vazio.', 400);
  }

  if (buffer.length > LOGO_MAX_BYTES) {
    throw new LogoValidationError('Logo excede o limite de 512 KB.', 400);
  }

  const detected = detectAllowedImageFormat(buffer);
  if (!detected) {
    throw new LogoValidationError(
      'Formato invalido. Envie apenas imagem PNG ou WEBP valida (SVG nao e aceito).',
      400,
    );
  }

  let processed: Buffer;
  try {
    processed = await sharp(buffer, { limitInputPixels: MAX_INPUT_PIXELS })
      .rotate()
      .resize(LOGO_MAX_DIMENSION, LOGO_MAX_DIMENSION, {
        fit: 'inside',
        withoutEnlargement: true,
      })
      .webp({ quality: 90 })
      .toBuffer();
  } catch {
    throw new LogoValidationError('Nao foi possivel processar a imagem enviada.', 400);
  }

  const logosDir = getLogosDir(uploadsDir);
  mkdirSync(logosDir, { recursive: true });

  const filename = `${randomUUID()}.webp`;
  const outputPath = join(logosDir, filename);
  writeFileSync(outputPath, processed);

  return {
    filename,
    logoUrl: `/uploads/logos/${filename}`,
    outputPath,
  };
}
