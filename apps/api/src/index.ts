import { createApp } from './app';
import type { Env } from './env';
import { releaseExpiredHolds } from './lib/db';

const app = createApp();

export default {
  fetch: app.fetch,
  /** Every 15 minutes: holds whose time ran out free their slots. */
  async scheduled(_event: ScheduledController, env: Env, ctx: ExecutionContext) {
    ctx.waitUntil(releaseExpiredHolds(env.DB).then(() => undefined));
  },
} satisfies ExportedHandler<Env>;
