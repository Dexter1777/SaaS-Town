import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isSafeHttpUrl } from '@saas-town/shared';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { StoreRepository } from '../db/storeRepository.js';

const slugParamsSchema = z.object({
  slug: z.string().trim().min(1).max(80),
});

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function buildMetaTags(params: {
  title: string;
  description: string;
  canonicalUrl: string;
  imageUrl: string;
}): string {
  const safeTitle = escapeHtml(params.title);
  const safeDescription = escapeHtml(params.description);
  const safeUrl = escapeHtml(params.canonicalUrl);
  const safeImage = escapeHtml(params.imageUrl);

  return [
    `<title>${safeTitle}</title>`,
    `<meta name="description" content="${safeDescription}" />`,
    `<meta property="og:title" content="${safeTitle}" />`,
    `<meta property="og:description" content="${safeDescription}" />`,
    '<meta property="og:type" content="website" />',
    `<meta property="og:url" content="${safeUrl}" />`,
    `<meta property="og:image" content="${safeImage}" />`,
  ].join('\n    ');
}

function findSpaIndexHtmlPath(): string | null {
  const currentDir = dirname(fileURLToPath(import.meta.url));
  const candidate = resolve(currentDir, '../../../web/dist/index.html');
  return existsSync(candidate) ? candidate : null;
}

export interface OpenGraphRoutesOptions {
  storeRepo: StoreRepository;
  webUrl: string;
  spaIndexHtmlPath?: string | null;
}

export function registerOpenGraphRoutes(
  app: FastifyInstance,
  options: OpenGraphRoutesOptions,
): void {
  const { storeRepo } = options;
  const normalizedWebUrl = options.webUrl.replace(/\/+$/, '');
  const baseUrl = isSafeHttpUrl(normalizedWebUrl) ? normalizedWebUrl : 'http://localhost:5173';
  const resolvedSpaPath =
    options.spaIndexHtmlPath === undefined ? findSpaIndexHtmlPath() : options.spaIndexHtmlPath;

  app.get('/loja/:slug', async (request, reply) => {
    const parsed = slugParamsSchema.safeParse(request.params);
    if (!parsed.success) {
      return reply
        .code(400)
        .type('text/html; charset=utf-8')
        .send(
          '<!doctype html><html lang="pt-BR"><head><title>SaaS Town</title></head><body><h1>Slug invalido</h1></body></html>',
        );
    }

    const store = await storeRepo.getPublicStoreBySlug(parsed.data.slug);
    if (!store) {
      return reply
        .code(404)
        .type('text/html; charset=utf-8')
        .send(
          '<!doctype html><html lang="pt-BR"><head><title>Loja nao encontrada — SaaS Town</title></head><body><h1>Loja nao encontrada</h1><a href="/">Voltar para SaaS Town</a></body></html>',
        );
    }

    const title = `${store.name} — SaaS Town`;
    const description = store.tagline || store.description;
    const encodedSlug = encodeURIComponent(store.slug);
    const canonicalUrl = `${baseUrl}/loja/${encodedSlug}`;
    const imageUrl = `${baseUrl}/assets/props/brick_wall.png`;
    const metaTags = buildMetaTags({ title, description, canonicalUrl, imageUrl });

    if (resolvedSpaPath && existsSync(resolvedSpaPath)) {
      const template = readFileSync(resolvedSpaPath, 'utf-8');
      const withoutTitle = template.replace(/<title>[\s\S]*?<\/title>/i, '');
      const html = withoutTitle.replace('</head>', `    ${metaTags}\n  </head>`);
      return reply.code(200).type('text/html; charset=utf-8').send(html);
    }

    const safeName = escapeHtml(store.name);
    const safeTagline = escapeHtml(store.tagline);
    const safeDescription = escapeHtml(store.description);
    const safeStreetName = escapeHtml(store.streetName);
    const safeCanonical = escapeHtml(canonicalUrl);
    const safeCityLink = escapeHtml(`${baseUrl}/?loja=${encodedSlug}`);
    const demoBadge = store.isDemo
      ? '<span style="display:inline-block;padding:4px 8px;border-radius:999px;background:#334155;color:#e2e8f0;font-size:12px;">Loja demonstracao</span>'
      : '';

    const html = `<!doctype html>
<html lang="pt-BR">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    ${metaTags}
  </head>
  <body style="font-family:system-ui,sans-serif;background:#1e2430;color:#f8fafc;padding:24px;line-height:1.5;">
    <main style="max-width:640px;margin:0 auto;background:#262f40;padding:24px;border-radius:12px;border:1px solid #3b475c;">
      ${demoBadge}
      <h1 style="margin:12px 0 4px;">${safeName}</h1>
      <p style="color:#cbd5e1;margin:0 0 12px;">${safeStreetName}</p>
      <p style="font-weight:600;">${safeTagline}</p>
      <p style="color:#cbd5e1;">${safeDescription}</p>
      <p style="margin-top:20px;">
        <a href="${safeCityLink}" style="display:inline-block;padding:10px 16px;background:#3b82f6;color:#ffffff;text-decoration:none;border-radius:8px;margin-right:12px;">Entrar na loja na cidade</a>
        <a href="${safeCanonical}" style="color:#93c5fd;">Abrir pagina da loja</a>
      </p>
    </main>
  </body>
</html>`;

    return reply.code(200).type('text/html; charset=utf-8').send(html);
  });
}
