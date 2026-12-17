import { Router } from 'express';
import { z } from 'zod';
import { authenticate, requireRole } from '../middleware/auth.js';
import { AppError } from '../middleware/errorHandler.js';
import { BatchModel, StudentModel, UserModel, isValidObjectId } from '../models/index.js';

const createBatchSchema = z.object({
  name: z.string().min(2).max(100),
  subject: z.string().min(1).max(80),
  daysOfWeek: z.array(z.string()).min(1).optional(),
  startTime: z.string().regex(/^\d{2}:\d{2}$/, 'Use HH:MM 24h format'),
  endTime: z.string().regex(/^\d{2}:\d{2}$/, 'Use HH:MM 24h format'),
  room: z.string().max(50).optional().nullable(),
  teacherId: z.string().optional().nullable()
});

const updateBatchSchema = createBatchSchema.partial().extend({
  isActive: z.boolean().optional()
});

export function createBatchRouter(): Router {
  const router = Router();
  router.use(authenticate);

  router.get('/', async (req, res, next) => {
    try {
      const { instituteId, role, userId } = req.auth!;
      const filter: Record<string, unknown> = { instituteId };
      if (role === 'teacher') {
        filter.teacherId = userId;
        filter.isActive = true;
      }

      const batches = await BatchModel.find(filter)
        .populate('teacherId', 'name phone')
        .sort({ startTime: 1, name: 1 });

      const counts = await StudentModel.aggregate<{ _id: string; count: number }>([
        { $match: { instituteId: batches[0]?.instituteId ?? undefined, status: 'active' } },
        { $unwind: '$batchIds' },
        { $group: { _id: { $toString: '$batchIds' }, count: { $sum: 1 } } }
      ]);
      const countMap = new Map(counts.map((c) => [c._id, c.count]));

      res.json({
        success: true,
        data: batches.map((b) => {
          const obj = b.toJSON() as Record<string, unknown>;
          const teacherPop = obj.teacherId && typeof obj.teacherId === 'object' ? obj.teacherId : null;
          return {
            ...obj,
            teacher: teacherPop,
            teacherId: teacherPop ? (teacherPop as { id: string }).id : obj.teacherId,
            studentCount: countMap.get(b.id) ?? 0
          };
        })
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/', requireRole('owner', 'admin'), async (req, res, next) => {
    try {
      const input = createBatchSchema.parse(req.body);
      if (input.teacherId) {
        if (!isValidObjectId(input.teacherId)) {
          throw new AppError(400, 'INVALID_TEACHER', 'Invalid teacher ID');
        }
        const teacher = await UserModel.findOne({
          _id: input.teacherId,
          instituteId: req.auth!.instituteId,
          isActive: true
        });
        if (!teacher) {
          throw new AppError(400, 'INVALID_TEACHER', 'Selected teacher does not belong to this institute');
        }
      }

      const batch = await BatchModel.create({
        instituteId: req.auth!.instituteId,
        name: input.name.trim(),
        subject: input.subject.trim(),
        daysOfWeek: input.daysOfWeek ?? ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
        startTime: input.startTime,
        endTime: input.endTime,
        room: input.room?.trim() || null,
        teacherId: input.teacherId || null
      });

      await batch.populate('teacherId', 'name phone');
      const obj = batch.toJSON() as Record<string, unknown>;
      const teacherPop = obj.teacherId && typeof obj.teacherId === 'object' ? obj.teacherId : null;

      res.status(201).json({
        success: true,
        data: {
          ...obj,
          teacher: teacherPop,
          teacherId: teacherPop ? (teacherPop as { id: string }).id : obj.teacherId
        }
      });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/:id', requireRole('owner', 'admin'), async (req, res, next) => {
    try {
      const batchId = String(req.params.id);
      if (!isValidObjectId(batchId)) {
        throw new AppError(404, 'BATCH_NOT_FOUND', 'Batch not found');
      }
      const input = updateBatchSchema.parse(req.body);
      const existing = await BatchModel.findOne({
        _id: batchId,
        instituteId: req.auth!.instituteId
      });
      if (!existing) {
        throw new AppError(404, 'BATCH_NOT_FOUND', 'Batch not found');
      }

      if (input.teacherId) {
        if (!isValidObjectId(input.teacherId)) {
          throw new AppError(400, 'INVALID_TEACHER', 'Invalid teacher ID');
        }
        const teacher = await UserModel.findOne({
          _id: input.teacherId,
          instituteId: req.auth!.instituteId,
          isActive: true
        });
        if (!teacher) {
          throw new AppError(400, 'INVALID_TEACHER', 'Selected teacher does not belong to this institute');
        }
      }

      const updateFields: Record<string, unknown> = {};
      if (input.name !== undefined) updateFields.name = input.name.trim();
      if (input.subject !== undefined) updateFields.subject = input.subject.trim();
      if (input.daysOfWeek !== undefined) updateFields.daysOfWeek = input.daysOfWeek;
      if (input.startTime !== undefined) updateFields.startTime = input.startTime;
      if (input.endTime !== undefined) updateFields.endTime = input.endTime;
      if (input.room !== undefined) updateFields.room = input.room?.trim() || null;
      if (input.teacherId !== undefined) updateFields.teacherId = input.teacherId || null;
      if (input.isActive !== undefined) updateFields.isActive = input.isActive;

      const updated = await BatchModel.findByIdAndUpdate(
        existing._id,
        { $set: updateFields },
        { new: true }
      ).populate('teacherId', 'name phone');

      const obj = updated!.toJSON() as Record<string, unknown>;
      const teacherPop = obj.teacherId && typeof obj.teacherId === 'object' ? obj.teacherId : null;
      res.json({
        success: true,
        data: {
          ...obj,
          teacher: teacherPop,
          teacherId: teacherPop ? (teacherPop as { id: string }).id : obj.teacherId
        }
      });
    } catch (err) {
      next(err);
    }
  });

  router.get('/:id/students', async (req, res, next) => {
    try {
      const batchId = String(req.params.id);
      if (!isValidObjectId(batchId)) {
        throw new AppError(404, 'BATCH_NOT_FOUND', 'Batch not found');
      }
      const batch = await BatchModel.findOne({
        _id: batchId,
        instituteId: req.auth!.instituteId
      });
      if (!batch) {
        throw new AppError(404, 'BATCH_NOT_FOUND', 'Batch not found');
      }
      if (req.auth!.role === 'teacher' && String(batch.teacherId) !== req.auth!.userId) {
        throw new AppError(403, 'FORBIDDEN', 'You can only view students in your own assigned batches');
      }

      const projection =
        req.auth!.role === 'teacher'
          ? 'studentCode name parentName classGrade photoUrl status'
          : 'studentCode name parentName parentPhone classGrade photoUrl status';

      const students = await StudentModel.find(
        {
          instituteId: req.auth!.instituteId,
          batchIds: batch._id,
          status: 'active'
        },
        projection
      ).sort({ name: 1 });

      res.json({
        success: true,
        data: {
          batch: batch.toJSON(),
          students: students.map((s) => s.toJSON())
        }
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/enroll', requireRole('owner', 'admin'), async (req, res, next) => {
    try {
      const batchId = String(req.params.id);
      if (!isValidObjectId(batchId)) {
        throw new AppError(404, 'BATCH_NOT_FOUND', 'Batch not found');
      }
      const body = z
        .object({
          studentIds: z.array(z.string()).min(1)
        })
        .parse(req.body);

      const batch = await BatchModel.findOne({
        _id: batchId,
        instituteId: req.auth!.instituteId
      });
      if (!batch) {
        throw new AppError(404, 'BATCH_NOT_FOUND', 'Batch not found');
      }

      if (body.studentIds.some((id) => !isValidObjectId(id))) {
        throw new AppError(400, 'INVALID_STUDENTS', 'Invalid student ID');
      }

      const validStudents = await StudentModel.find({
        _id: { $in: body.studentIds },
        instituteId: req.auth!.instituteId
      });
      if (validStudents.length !== body.studentIds.length) {
        throw new AppError(400, 'INVALID_STUDENTS', 'One or more students do not belong to this institute');
      }

      await StudentModel.updateMany(
        { _id: { $in: body.studentIds }, instituteId: req.auth!.instituteId },
        { $addToSet: { batchIds: batch._id } }
      );

      res.json({ success: true, data: { enrolledCount: validStudents.length } });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
