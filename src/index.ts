import express from 'express';
import { config } from './config';
import { initDb } from './db';
import { registerWebRoutes } from './web/home';
import { registerWebhookRoutes, RequestWithRawBody } from './whatsapp/webhook';

export async function createApp(dbPath = config.dbPath): Promise<express.Express> {
  await initDb(dbPath);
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
  createApp()
    .then((app) => {
      app.listen(config.port, '0.0.0.0', () => {
        console.log(`Hisaab Kitaab listening on http://localhost:${config.port}`);
      });
    })
    .catch((err) => {
      console.error('Failed to start Hisaab Kitaab:', err);
      process.exit(1);
    });
}
