import { z } from 'zod';
import { buildApp } from './app.js';
import { assertProductionEnv } from './config/features.js';

const envSchema = z.object({
  PORT: z.coerce.number().int().min(1).max(65535).default(3001),
  HOST: z.string().min(1).default('0.0.0.0'),
});

async function main(): Promise<void> {
  assertProductionEnv(process.env);
  const env = envSchema.parse(process.env);
  const app = await buildApp({ logger: true });

  let shuttingDown = false;
  const shutdown = async (signal: NodeJS.Signals) => {
    if (shuttingDown) {
      return;
    }
    shuttingDown = true;
    app.log.info({ signal }, 'Encerrando servidor SaaS Town...');
    try {
      await app.close();
      process.exit(0);
    } catch (error) {
      app.log.error(error, 'Erro ao encerrar servidor');
      process.exit(1);
    }
  };

  process.on('SIGINT', () => {
    void shutdown('SIGINT');
  });
  process.on('SIGTERM', () => {
    void shutdown('SIGTERM');
  });

  await app.listen({ port: env.PORT, host: env.HOST });
}

main().catch((error: unknown) => {
  console.error('Falha ao iniciar servidor SaaS Town:', error);
  process.exit(1);
});
