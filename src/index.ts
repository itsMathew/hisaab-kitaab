import express from 'express';
import { config } from './config';
import { initDb } from './db';
import { registerWebRoutes } from './web/home';
import { registerWebhookRoutes, RequestWithRawBody } from './whatsapp/webhook';

export function createApp(dbPath = config.dbPath): express.Express {
  initDb(dbPath);
  const app = express();
  app.use(
    express.json({
      limit: '15mb',
      verify: (req, _res, buf) => {
        (req as RequestWithRawBody).rawBody = buf;
      },
    })
  );
  registerWebRoutes(app);
  registerWebhookRoutes(app);
  return app;
}

if (require.main === module) {
  const app = createApp();
  app.listen(config.port, '0.0.0.0', () => {
    console.log(`Hisaab Kitaab listening on http://0.0.0.0:${config.port}`);
  });
}
