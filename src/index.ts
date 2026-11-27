import express from 'express';
import { config } from './config';
import { initDb } from './db';
import { registerWebRoutes } from './web/home';
import { registerWebhookRoutes, RequestWithRawBody } from './whatsapp/webhook';

export function createApp(): express.Express {
  initDb(config.dbPath);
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
  app.listen(config.port, () => {
    console.log(`Hisaab Kitaab listening on http://localhost:${config.port}`);
  });
}
