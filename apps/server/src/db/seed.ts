import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DEMO_STORE_SEEDS } from '@saas-town/shared';
import { createDatabase } from './client.js';
import { createSqlitePlazaRepository, type PlazaRepository } from './plazaRepository.js';
import { createSqliteStoreRepository, type StoreRepository } from './storeRepository.js';

export async function runSeed(repo: StoreRepository, plazaRepo?: PlazaRepository): Promise<number> {
  const count = await repo.upsertDemoSeeds(DEMO_STORE_SEEDS);
  if (plazaRepo) {
    await plazaRepo.upsertSeedEvents();
  }
  return count;
}

const isMainModule =
  process.argv[1] !== undefined && fileURLToPath(import.meta.url) === resolve(process.argv[1]);

if (isMainModule) {
  const client = createDatabase();
  try {
    const repo = createSqliteStoreRepository(client.db);
    const plazaRepo = createSqlitePlazaRepository(client.db);
    const seededCount = await runSeed(repo, plazaRepo);
    const counts = await repo.countStores();
    console.log(
      `Seed concluido: ${seededCount} lojas demo sincronizadas (total=${counts.total}, demo=${counts.demo}) em ${client.databasePath}`,
    );
  } finally {
    client.close();
  }
}
