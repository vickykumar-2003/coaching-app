import { Router } from 'express';
import { z } from 'zod';
import {
  PLAN_CATALOG,
  isValidIndianPhone,
  normalizeIndianPhone,
  type PlanTier
} from '../shared/constants.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import { AppError } from '../middleware/errorHandler.js';
import {
  AuditLogModel,
  InstituteModel,
  StudentModel,
  UserModel,
  isValidObjectId
} from '../models/index.js';
import { recordAuditLog } from '../services/audit.service.js';
import { isInstituteWriteAllowed } from '../services/whatsapp.service.js';

const updateSettingsSchema = z.object({
  name: z.string().min(2).max(120).optional(),
  address: z.string().max(300).optional().nullable(),
  city: z.string().max(80).optional().nullable(),
  email: z.string().email().optional().nullable().or(z.literal('')),
  upiId: z.string().max(120).optional().nullable(),
  overdueGraceDays: z.number().int().min(0).max(60).optional(),
  whatsappDailyLimit: z.number().int().min(10).max(5000).optional()
});

const createStaffSchema = z.object({
  name: z.string().min(2).max(100),
  phone: z.string().refine(isValidIndianPhone, 'Enter a valid 10-digit Indian mobile number'),
  role: z.enum(['admin', 'teacher'])
});

const updatePlanSchema = z.object({
  plan: z.enum(['basic', 'standard', 'premium', 'custom'])
});

export function createInstituteRouter(): Router {
  const router = Router();
  router.use(authenticate);

  router.get('/', async (req, res, next) => {
    try {
      const institute = await InstituteModel.findById(req.auth!.instituteId);
      if (!institute) throw new AppError(404, 'INSTITUTE_NOT_FOUND', 'Institute not found');

      const activeStudents = await StudentModel.countDocuments({
        instituteId: req.auth!.instituteId,
        status: 'active'
      });

      res.json({
        success: true,
        data: {
          institute: institute.toJSON(),
          activeStudents,
          writeAccess: isInstituteWriteAllowed(institute),
          planInfo: PLAN_CATALOG[(institute.plan as PlanTier) || 'trial'],
          availablePlans: Object.values(PLAN_CATALOG)
        }
      });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/', requireRole('owner'), async (req, res, next) => {
    try {
      const input = updateSettingsSchema.parse(req.body);
      const updateFields: Record<string, unknown> = {};
      if (input.name !== undefined) updateFields.name = input.name.trim();
      if (input.address !== undefined) updateFields.address = input.address?.trim() || null;
      if (input.city !== undefined) updateFields.city = input.city?.trim() || null;
      if (input.email !== undefined) updateFields.email = input.email ? input.email.trim() : null;
      if (input.upiId !== undefined) updateFields.upiId = input.upiId?.trim() || null;
      if (input.overdueGraceDays !== undefined) updateFields.overdueGraceDays = input.overdueGraceDays;
      if (input.whatsappDailyLimit !== undefined) updateFields.whatsappDailyLimit = input.whatsappDailyLimit;

      const updated = await InstituteModel.findByIdAndUpdate(
        req.auth!.instituteId,
        { $set: updateFields },
        { new: true }
      );
      if (!updated) throw new AppError(404, 'INSTITUTE_NOT_FOUND', 'Institute not found');

      await recordAuditLog({
        instituteId: req.auth!.instituteId,
        userId: req.auth!.userId,
        action: 'INSTITUTE_SETTINGS_UPDATED',
        entityType: 'institute',
        entityId: updated.id,
        details: input as Record<string, unknown>
      });

      res.json({ success: true, data: updated.toJSON() });
    } catch (err) {
      next(err);
    }
  });

  router.post('/plan', requireRole('owner'), async (req, res, next) => {
    try {
      const input = updatePlanSchema.parse(req.body);
      const updated = await InstituteModel.findByIdAndUpdate(
        req.auth!.instituteId,
        { $set: { plan: input.plan, subscriptionStatus: 'active' } },
        { new: true }
      );
      if (!updated) throw new AppError(404, 'INSTITUTE_NOT_FOUND', 'Institute not found');

      await recordAuditLog({
        instituteId: req.auth!.instituteId,
        userId: req.auth!.userId,
        action: 'SUBSCRIPTION_PLAN_CHANGED',
        entityType: 'institute',
        entityId: updated.id,
        details: { plan: input.plan }
      });

      res.json({
        success: true,
        data: {
          institute: updated.toJSON(),
          writeAccess: isInstituteWriteAllowed(updated),
          planInfo: PLAN_CATALOG[input.plan]
        }
      });
    } catch (err) {
      next(err);
    }
  });

  router.get('/staff', requireRole('owner', 'admin'), async (req, res, next) => {
    try {
      const staff = await UserModel.find({ instituteId: req.auth!.instituteId }).sort({
        role: 1,
        createdAt: 1
      });
      res.json({ success: true, data: staff.map((s) => s.toJSON()) });
    } catch (err) {
      next(err);
    }
  });

  router.post('/staff', requireRole('owner', 'admin'), async (req, res, next) => {
    try {
      const input = createStaffSchema.parse(req.body);
      if (req.auth!.role === 'admin' && input.role !== 'teacher') {
        throw new AppError(403, 'FORBIDDEN', 'Only institute owners can create admin accounts');
      }
      const phone = normalizeIndianPhone(input.phone);
      const existing = await UserModel.findOne({ phone });
      if (existing) {
        throw new AppError(409, 'PHONE_ALREADY_IN_USE', 'A user with this mobile number already exists');
      }

      const staff = await UserModel.create({
        instituteId: req.auth!.instituteId,
        name: input.name.trim(),
        phone,
        role: input.role,
        isActive: true
      });

      await recordAuditLog({
        instituteId: req.auth!.instituteId,
        userId: req.auth!.userId,
        action: 'STAFF_CREATED',
        entityType: 'user',
        entityId: staff.id,
        details: { role: staff.role, phone: staff.phone }
      });

      res.status(201).json({ success: true, data: staff.toJSON() });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/staff/:id', requireRole('owner'), async (req, res, next) => {
    try {
      const staffId = String(req.params.id);
      if (!isValidObjectId(staffId)) {
        throw new AppError(404, 'STAFF_NOT_FOUND', 'Staff member not found');
      }
      const body = z
        .object({
          name: z.string().min(2).max(100).optional(),
          isActive: z.boolean().optional(),
          role: z.enum(['admin', 'teacher']).optional()
        })
        .parse(req.body);

      const existing = await UserModel.findOne({
        _id: staffId,
        instituteId: req.auth!.instituteId
      });
      if (!existing) {
        throw new AppError(404, 'STAFF_NOT_FOUND', 'Staff member not found');
      }
      if (existing.role === 'owner') {
        throw new AppError(400, 'CANNOT_MODIFY_OWNER', 'Owner account cannot be deactivated here');
      }

      const updated = await UserModel.findByIdAndUpdate(existing._id, { $set: body }, { new: true });
      res.json({ success: true, data: updated?.toJSON() });
    } catch (err) {
      next(err);
    }
  });

  router.get('/audit-logs', requireRole('owner'), async (req, res, next) => {
    try {
      const logs = await AuditLogModel.find({ instituteId: req.auth!.instituteId })
        .populate('userId', 'name role')
        .sort({ createdAt: -1 })
        .limit(100);
      res.json({
        success: true,
        data: logs.map((l) => {
          const obj = l.toJSON() as Record<string, unknown>;
          if (obj.userId && typeof obj.userId === 'object') {
            obj.user = obj.userId;
          }
          return obj;
        })
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
