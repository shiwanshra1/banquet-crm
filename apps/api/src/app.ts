import { Hono } from 'hono';
import { cors } from 'hono/cors';
import type { AppEnv } from './env';
import { ApiError, errorBody } from './lib/errors';
import { requireAuth } from './middleware/auth';
import { bookings } from './routes/bookings';
import { cafe } from './routes/cafe';
import { hr } from './routes/hr';
import { dashboard } from './routes/dashboard';
import { inventory } from './routes/inventory';
import { leads } from './routes/leads';
import { me } from './routes/me';
import { org, orgsOpen } from './routes/orgs';
import { insights, reports } from './routes/reports';
import { customers, rooms } from './routes/rooms';
import { team } from './routes/team';
import { enquiries } from './routes/enquiries';
import { stock } from './routes/stock';
import { admin, help } from './routes/admin';
import { hotel } from './routes/hotel';
import { homes, homesPublic } from './routes/homes';
import { inbox, search } from './routes/search';
import { command, group, pub } from './routes/command';
import { download, io } from './routes/io';
import { ai, mcp, setInternalApp } from './routes/ai';

export function createApp() {
  const app = new Hono<AppEnv>();
  // The Android app is not a browser, so CORS only matters for the Phase 2 web console.
  app.use('/v1/*', cors({ origin: '*', allowHeaders: ['authorization', 'content-type', 'x-org-id', 'x-staff-pin'], allowMethods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'], maxAge: 600 }));

  // Public pages behind QR codes: read-only menu and guest feedback. No login, no personal data shown.
  app.route('/p', pub);
  // Taken dates of one Airbnb home, for booking sites to read (secret link, no guest details).
  app.route('/h', homesPublic);
  // One-time Excel/CSV download links, and the Claude / ChatGPT connector (MCP + OAuth) at the root.
  app.route('/x', download);
  app.route('/', mcp);

  app.get('/v1/health', (c) => c.json({ ok: true, service: 'atithiflow-api', at: new Date().toISOString() }));

  app.use('/v1/*', requireAuth);
  app.route('/v1/me', me);
  app.route('/v1/orgs', orgsOpen);
  app.route('/v1/org', org);
  app.route('/v1/dashboard', dashboard);
  app.route('/v1/leads', leads);
  app.route('/v1/bookings', bookings);
  app.route('/v1/inventory', inventory);
  // Phase 2
  app.route('/v1/hr', hr);
  app.route('/v1/cafe', cafe);
  app.route('/v1/rooms', rooms);
  app.route('/v1/customers', customers);
  app.route('/v1/reports', reports);
  app.route('/v1/insights', insights);
  // Phase 3
  app.route('/v1/team', team);
  app.route('/v1/enquiries', enquiries);
  app.route('/v1/stock', stock);
  app.route('/v1/hotel', hotel);
  app.route('/v1/homes', homes);
  app.route('/v1/help', help);
  app.route('/v1/admin', admin);
  app.route('/v1/command', command);
  app.route('/v1/group', group);
  app.route('/v1/search', search);
  app.route('/v1/inbox', inbox);
  app.route('/v1/io', io);
  app.route('/v1/ai', ai);

  app.notFound((c) => c.json(errorBody('not_found', 'No such route.'), 404));
  app.onError((err, c) => {
    if (err instanceof ApiError) return c.json(errorBody(err.code, err.message, err.details), err.status);
    if (err instanceof SyntaxError) return c.json(errorBody('bad_json', 'The request was not valid JSON.'), 400);
    // Never log bodies or tokens: they can hold personal data.
    console.error('Unhandled', err instanceof Error ? `${err.name}: ${err.message}` : typeof err);
    return c.json(errorBody('server_error', 'Something went wrong. Please try again.'), 500);
  });
  setInternalApp(app);
  return app;
}
