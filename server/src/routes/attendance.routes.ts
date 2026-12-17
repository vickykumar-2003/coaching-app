import { Router } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import { env } from '../config/env.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import { AppError } from '../middleware/errorHandler.js';
import {
  AttendanceModel,
  BatchModel,
  StudentModel,
  isValidObjectId
} from '../models/index.js';
import { formatIsoDate, toUtcDateOnly } from '../services/fee.service.js';
import type { JobQueueManager } from '../services/queue.service.js';

const submitAttendanceSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD format'),
  records: z
    .array(
      z.object({
        studentId: z.string().min(1),
        status: z.enum(['present', 'absent', 'late', 'leave'])
      })
    )
    .min(1)
});

function getMonthDateRange(monthStr: string): { start: Date; end: Date; dates: string[] } {
  const match = /^(\d{4})-(\d{2})$/.exec(monthStr);
  if (!match) {
    throw new AppError(400, 'INVALID_MONTH', 'Month must be YYYY-MM format');
  }
  const year = Number(match[1]);
  const monthIndex = Number(match[2]) - 1;
  const start = new Date(Date.UTC(year, monthIndex, 1));
  const lastDay = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
  const end = new Date(Date.UTC(year, monthIndex, lastDay));

  const dates: string[] = [];
  for (let d = 1; d <= lastDay; d++) {
    dates.push(formatIsoDate(new Date(Date.UTC(year, monthIndex, d))));
  }
  return { start, end, dates };
}

export function createAttendanceRouter(queue: JobQueueManager): Router {
  const router = Router();
  router.use(authenticate);

  router.get('/batch/:batchId', async (req, res, next) => {
    try {
      const instituteId = req.auth!.instituteId;
      const batchId = String(req.params.batchId);
      if (!isValidObjectId(batchId)) {
        throw new AppError(404, 'BATCH_NOT_FOUND', 'Batch not found');
      }

      const dateStr =
        typeof req.query.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.date)
          ? req.query.date
          : formatIsoDate(new Date());
      const dateObj = toUtcDateOnly(dateStr);

      const batch = await BatchModel.findOne({ _id: batchId, instituteId }).populate(
        'teacherId',
        'name'
      );
      if (!batch) {
        throw new AppError(404, 'BATCH_NOT_FOUND', 'Batch not found');
      }
      const batchTeacherId =
        batch.teacherId && typeof batch.teacherId === 'object'
          ? String((batch.teacherId as unknown as { _id: unknown })._id)
          : String(batch.teacherId ?? '');

      if (req.auth!.role === 'teacher' && batchTeacherId !== req.auth!.userId) {
        throw new AppError(
          403,
          'FORBIDDEN',
          'Teachers can only access attendance for their own batches'
        );
      }

      const [students, existing] = await Promise.all([
        StudentModel.find(
          { instituteId, batchIds: batch._id, status: 'active' },
          'studentCode name classGrade whatsappOptIn'
        ).sort({ name: 1 }),
        AttendanceModel.find({ instituteId, batchId: batch._id, date: dateObj })
      ]);

      const statusByStudent = new Map(existing.map((a) => [String(a.studentId), a.status]));
      const roster = students.map((s) => ({
        ...s.toJSON(),
        status: statusByStudent.get(s.id) ?? 'present',
        isMarked: statusByStudent.has(s.id)
      }));

      res.json({
        success: true,
        data: {
          batch: batch.toJSON(),
          date: dateStr,
          alreadyMarked: existing.length > 0,
          roster
        }
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/batch/:batchId', async (req, res, next) => {
    try {
      const instituteId = req.auth!.instituteId;
      const batchId = String(req.params.batchId);
      if (!isValidObjectId(batchId)) {
        throw new AppError(404, 'BATCH_NOT_FOUND', 'Batch not found');
      }
      const input = submitAttendanceSchema.parse(req.body);
      const dateObj = toUtcDateOnly(input.date);

      const batch = await BatchModel.findOne({ _id: batchId, instituteId });
      if (!batch) {
        throw new AppError(404, 'BATCH_NOT_FOUND', 'Batch not found');
      }
      if (req.auth!.role === 'teacher' && String(batch.teacherId) !== req.auth!.userId) {
        throw new AppError(
          403,
          'FORBIDDEN',
          'Teachers can only mark attendance for their own batches'
        );
      }

      if (input.records.some((r) => !isValidObjectId(r.studentId))) {
        throw new AppError(400, 'INVALID_STUDENTS', 'Invalid student ID');
      }

      const validStudents = await StudentModel.find(
        {
          _id: { $in: input.records.map((r) => r.studentId) },
          instituteId,
          batchIds: batch._id
        },
        '_id'
      );
      const validSet = new Set(validStudents.map((s) => s.id));
      if (input.records.some((r) => !validSet.has(r.studentId))) {
        throw new AppError(400, 'INVALID_STUDENTS', 'Some students are not enrolled in this batch');
      }

      // Single bulkWrite upsert for all records in batch
      const instituteObjId = new mongoose.Types.ObjectId(instituteId);
      const markerObjId = new mongoose.Types.ObjectId(req.auth!.userId);
      await AttendanceModel.bulkWrite(
        input.records.map((rec) => ({
          updateOne: {
            filter: {
              studentId: new mongoose.Types.ObjectId(rec.studentId),
              batchId: batch._id,
              date: dateObj
            },
            update: {
              $set: {
                instituteId: instituteObjId,
                status: rec.status,
                markedBy: markerObjId
              }
            },
            upsert: true
          }
        }))
      );

      let alertsQueued = 0;
      let alertsCancelled = 0;
      for (const rec of input.records) {
        const jobKey = `absence:${instituteId}:${batch.id}:${rec.studentId}:${input.date}`;
        if (rec.status === 'absent') {
          await queue.enqueue(
            'absence_alert',
            {
              instituteId,
              batchId: batch.id,
              studentId: rec.studentId,
              date: input.date,
              jobKey
            },
            {
              delayMs: env.absenceAlertDelayMs,
              jobKey
            }
          );
          alertsQueued++;
        } else {
          const cancelled = await queue.cancelByJobKey(jobKey);
          if (cancelled) alertsCancelled++;
        }
      }

      res.json({
        success: true,
        data: {
          batchId: batch.id,
          date: input.date,
          markedCount: input.records.length,
          absentCount: input.records.filter((r) => r.status === 'absent').length,
          alertsQueued,
          alertsCancelled,
          graceWindowMinutes: Math.round(env.absenceAlertDelayMs / 60000)
        }
      });
    } catch (err) {
      next(err);
    }
  });

  router.get('/register/:batchId', async (req, res, next) => {
    try {
      const instituteId = req.auth!.instituteId;
      const batchId = String(req.params.batchId);
      if (!isValidObjectId(batchId)) {
        throw new AppError(404, 'BATCH_NOT_FOUND', 'Batch not found');
      }
      const monthStr =
        typeof req.query.month === 'string' && /^\d{4}-\d{2}$/.test(req.query.month)
          ? req.query.month
          : formatIsoDate(new Date()).slice(0, 7);

      const batch = await BatchModel.findOne({ _id: batchId, instituteId });
      if (!batch) {
        throw new AppError(404, 'BATCH_NOT_FOUND', 'Batch not found');
      }
      if (req.auth!.role === 'teacher' && String(batch.teacherId) !== req.auth!.userId) {
        throw new AppError(
          403,
          'FORBIDDEN',
          'Teachers can only view registers for their own batches'
        );
      }

      const { start, end, dates } = getMonthDateRange(monthStr);

      const [students, records] = await Promise.all([
        StudentModel.find(
          { instituteId, batchIds: batch._id, status: 'active' },
          'studentCode name'
        ).sort({ name: 1 }),
        AttendanceModel.find({
          instituteId,
          batchId: batch._id,
          date: { $gte: start, $lte: end }
        })
      ]);

      const mapByStudent = new Map<string, Record<string, string>>();
      for (const rec of records) {
        const sid = String(rec.studentId);
        const dStr = formatIsoDate(rec.date);
        const studentMap = mapByStudent.get(sid) ?? {};
        studentMap[dStr] = rec.status;
        mapByStudent.set(sid, studentMap);
      }

      const rows = students.map((s) => {
        const statuses = mapByStudent.get(s.id) ?? {};
        const values = Object.values(statuses);
        const presentCount = values.filter((v) => v === 'present' || v === 'late').length;
        const absentCount = values.filter((v) => v === 'absent').length;
        const totalMarked = values.length;
        const percentage = totalMarked > 0 ? Math.round((presentCount / totalMarked) * 100) : 100;

        return {
          student: s.toJSON(),
          statuses,
          presentCount,
          absentCount,
          totalMarked,
          percentage
        };
      });

      res.json({
        success: true,
        data: {
          batch: batch.toJSON(),
          month: monthStr,
          dates,
          rows
        }
      });
    } catch (err) {
      next(err);
    }
  });

  router.get('/student/:studentId', requireRole('owner', 'admin'), async (req, res, next) => {
    try {
      const instituteId = req.auth!.instituteId;
      const studentId = String(req.params.studentId);
      if (!isValidObjectId(studentId)) {
        throw new AppError(404, 'STUDENT_NOT_FOUND', 'Student not found');
      }
      const monthStr =
        typeof req.query.month === 'string' && /^\d{4}-\d{2}$/.test(req.query.month)
          ? req.query.month
          : formatIsoDate(new Date()).slice(0, 7);
      const { start, end } = getMonthDateRange(monthStr);

      const student = await StudentModel.findOne({ _id: studentId, instituteId });
      if (!student) {
        throw new AppError(404, 'STUDENT_NOT_FOUND', 'Student not found');
      }

      const records = await AttendanceModel.find({
        instituteId,
        studentId: student._id,
        date: { $gte: start, $lte: end }
      })
        .populate('batchId', 'name')
        .sort({ date: -1 });

      const presentCount = records.filter(
        (r) => r.status === 'present' || r.status === 'late'
      ).length;
      const absentCount = records.filter((r) => r.status === 'absent').length;
      const totalMarked = records.length;

      res.json({
        success: true,
        data: {
          month: monthStr,
          summary: {
            presentCount,
            absentCount,
            totalMarked,
            percentage: totalMarked > 0 ? Math.round((presentCount / totalMarked) * 100) : 100
          },
          records: records.map((r) => {
            const obj = r.toJSON() as Record<string, unknown>;
            if (obj.batchId && typeof obj.batchId === 'object') {
              obj.batch = obj.batchId;
            }
            return obj;
          })
        }
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
