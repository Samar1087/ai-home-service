import express from 'express';
import {
  getAllServices,
  createService,
  getServiceOptions,
  calculateServiceQuote,
  updateService,
} from '../controllers/serviceController.js';
import { authenticateToken, requireRole } from '../middleware/auth.js';

const router = express.Router();

router.get('/', getAllServices);
router.post('/', authenticateToken, requireRole('admin'), createService);
router.get('/:id/options', getServiceOptions);
router.post('/:id/calculate-price', calculateServiceQuote);
router.put('/:id', authenticateToken, requireRole('admin'), updateService);

export default router;
