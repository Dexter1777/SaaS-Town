import {
  BLOCK0_LAYOUT,
  type ClientToServerEvents,
  type ServerToClientEvents,
} from '@saas-town/shared';
import { io as createSocketClient, type Socket } from 'socket.io-client';
import { buildAppWithContext } from '../src/app.js';

type TypedClient = Socket<ServerToClientEvents, ClientToServerEvents>;

const CLIENT_COUNT = 100;
const MOVE_TICKS = 10;

function percentile(values: number[], p: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[idx] ?? 0;
}

async function main(): Promise<void> {
  const ctx = await buildAppWithContext({
    databasePath: ':memory:',
    logger: false,
    enableRealtime: true,
    seedOnStart: true,
  });

  const clients: TypedClient[] = [];
  const joinLatenciesMs: number[] = [];
  const chatLatenciesMs: number[] = [];
  let errors = 0;

  try {
    await ctx.app.listen({ port: 0, host: '127.0.0.1' });
    const address = ctx.app.server.address();
    if (!address || typeof address === 'string') {
      throw new Error('Server address unavailable');
    }
    const url = `http://127.0.0.1:${address.port}`;

    const districts = BLOCK0_LAYOUT.districts.filter((d) => d.id !== 'praca-central');

    // Conectar 100 clientes simultaneos distribuidos nos 4 distritos
    await Promise.all(
      Array.from({ length: CLIENT_COUNT }, async (_, index) => {
        const socket: TypedClient = createSocketClient(url, {
          transports: ['websocket'],
          forceNew: true,
          reconnection: false,
        });
        clients.push(socket);

        const startedAt = performance.now();
        await new Promise<void>((resolve, reject) => {
          const timer = setTimeout(() => reject(new Error(`Connect timeout #${index}`)), 10_000);
          socket.once('connect', () => {
            clearTimeout(timer);
            resolve();
          });
          socket.once('connect_error', (err) => {
            clearTimeout(timer);
            reject(err);
          });
        });

        const joinAck = await socket.emitWithAck('player:join', {
          actorKey: `load-user-${index}`,
          displayName: `Bot${index}`,
          skin: 'indigo',
          intentTag: 'Carga',
        });
        joinLatenciesMs.push(performance.now() - startedAt);
        if (!joinAck.ok) {
          errors += 1;
        }

        const district = districts[index % districts.length];
        if (district) {
          await socket.emitWithAck('player:teleport_district', { districtId: district.id });
        }
      }),
    );

    // 10 ticks de movimento por cliente
    const moveStart = performance.now();
    for (let tick = 1; tick <= MOVE_TICKS; tick += 1) {
      for (let i = 0; i < clients.length; i += 1) {
        const client = clients[i];
        const district = districts[i % districts.length];
        if (!client || !district) continue;
        client.emit('player:move', {
          x: district.fastTravelPoint.x + tick * 2,
          y: district.fastTravelPoint.y + (tick % 2 === 0 ? 2 : -2),
          direction: tick % 2 === 0 ? 'right' : 'left',
          isMoving: true,
          seq: tick,
        });
      }
      await new Promise((r) => setTimeout(r, 15));
    }
    const moveDurationMs = performance.now() - moveStart;

    // 1 rodada de chat por cliente
    await Promise.all(
      clients.map(async (client, index) => {
        const start = performance.now();
        try {
          const ack = await client.emitWithAck('chat:send', {
            text: `Ola carga #${index}`,
          });
          chatLatenciesMs.push(performance.now() - start);
          if (!ack.ok) {
            errors += 1;
          }
        } catch {
          errors += 1;
        }
      }),
    );

    const mem = process.memoryUsage();
    const summary = {
      clients: CLIENT_COUNT,
      moveTicksPerClient: MOVE_TICKS,
      totalMovePackets: CLIENT_COUNT * MOVE_TICKS,
      moveBurstDurationMs: Number(moveDurationMs.toFixed(1)),
      joinLatencyP50Ms: Number(percentile(joinLatenciesMs, 50).toFixed(1)),
      joinLatencyP95Ms: Number(percentile(joinLatenciesMs, 95).toFixed(1)),
      chatLatencyP50Ms: Number(percentile(chatLatenciesMs, 50).toFixed(1)),
      chatLatencyP95Ms: Number(percentile(chatLatenciesMs, 95).toFixed(1)),
      rssMb: Number((mem.rss / (1024 * 1024)).toFixed(1)),
      heapUsedMb: Number((mem.heapUsed / (1024 * 1024)).toFixed(1)),
      errors,
    };

    console.log(JSON.stringify(summary, null, 2));
    if (errors > 0) {
      process.exitCode = 1;
    }
  } finally {
    for (const client of clients) {
      client.disconnect();
    }
    await ctx.app.close();
  }
}

main().catch((error: unknown) => {
  console.error('Load test failed:', error);
  process.exit(1);
});
