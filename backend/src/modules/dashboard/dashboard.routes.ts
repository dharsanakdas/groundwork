import { Router } from 'express';
import { z } from 'zod';
import { actorOf, allow } from '../../auth/middleware';
import { objectId } from '../../common/ids';
import { dashboard, projectBudget } from './dashboard.service';

const router = Router();

router.get('/', allow('dashboard:read'), async (req, res) => {
  const { projectId } = z.object({ projectId: objectId.optional() }).parse(req.query);
  res.json(await dashboard(actorOf(req), projectId));
});

router.get('/budget/:projectId', allow('expense:read'), async (req, res) => {
  res.json(await projectBudget(actorOf(req), objectId.parse(req.params.projectId)));
});

export default router;
