import { Router } from 'express';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { getOverview } from './overview.service.js';

const router = Router();

router.get(
  '/',
  asyncHandler(async (_req, res) => {
    const overview = await getOverview();
    res.json({ data: overview });
  }),
);

export default router;
