import { Hono } from 'hono';
import { requirePrincipal } from '../auth/provider';
import type { AppEnv } from '../http/errors';
import { sendSuccess } from '../http/errors';
import type { BackupService } from '../services/backup';

export function createBackupRoutes(service: BackupService) {
  const routes = new Hono<AppEnv>();

  routes.get('/api/backup', async (c) => {
    const principal = await requirePrincipal(c);
    return sendSuccess(c, await service.export(principal));
  });

  return routes;
}
