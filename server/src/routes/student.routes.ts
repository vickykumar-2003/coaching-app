import { Router } from 'express';
import { z } from 'zod';
import { parse } from 'csv-parse/sync';
import {
  PLAN_CATALOG,
  isValidIndianPhone,
  normalizeIndianPhone,
  type FeeFrequency,
  type PlanTier
} from '../shared/constants.js';
import {
  authenticate,
  requireActiveSubscription,
  requireRole
} from '../middleware/auth.js';
import { AppError } from '../middleware/errorHandler.js';
import {
  AttendanceModel,
  BatchModel,
  FeeDueModel,
  FeePlanModel,
  InstituteModel,
  MessageModel,
  StudentModel,
  isValidObjectId
} from '../models/index.js';
import {
  computeDueStatus,
  generateInstallmentSchedule,
  getStudentLedgerSummary,
  toUtcDateOnly
} from '../services/fee.service.js';

const createStudentSchema = z.object({
  name: z.string().min(2).max(120),
  parentName: z.string().max(120).optional().nullable(),
  parentPhone: z.string().refine(isValidIndianPhone, 'Enter a valid 10-digit Indian mobile number'),
  whatsappOptIn: z.boolean().default(true),
  classGrade: z.string().max(40).optional().nullable(),
  photoUrl: z.string().max(500).optional().nullable(),
  admissionDate: z.string().optional(),
  monthlyFee: z.number().int().nonnegative().optional().nullable(),
  notes: z.string().max(500).optional().nullable(),
  batchIds: z.array(z.string()).optional().default([]),
  feePlan: z
    .object({
      title: z.string().max(100).optional(),
      totalAmount: z.number().int().positive(),
      installments: z.number().int().min(1).max(60).default(1),
      frequency: z.enum(['monthly', 'quarterly', 'one_time']).default('monthly'),
      startDate: z.string()
    })
    .optional()
});

const updateStudentSchema = z.object({
  name: z.string().min(2).max(120).optional(),
  parentName: z.string().max(120).optional().nullable(),
  parentPhone: z
    .string()
    .refine(isValidIndianPhone, 'Enter a valid 10-digit Indian mobile number')
    .optional(),
  whatsappOptIn: z.boolean().optional(),
  classGrade: z.string().max(40).optional().nullable(),
  photoUrl: z.string().max(500).optional().nullable(),
  monthlyFee: z.number().int().nonnegative().optional().nullable(),
  notes: z.string().max(500).optional().nullable(),
  status: z.enum(['active', 'inactive']).optional(),
  batchIds: z.array(z.string()).optional()
});

const csvPreviewSchema = z.object({
  csvText: z.string().min(1),
  mapping: z
    .object({
      name: z.string().default('name'),
      parentName: z.string().default('parent_name'),
      parentPhone: z.string().default('parent_phone'),
      classGrade: z.string().default('class_grade'),
      monthlyFee: z.string().default('monthly_fee'),
      batchName: z.string().default('batch'),
      whatsappOptIn: z.string().default('whatsapp_opt_in'),
      notes: z.string().default('notes')
    })
    .optional()
});

interface ValidatedCsvRow {
  rowNumber: number;
  name: string;
  parentName: string | null;
  parentPhone: string;
  classGrade: string | null;
  monthlyFee: number | null;
  batchName: string | null;
  whatsappOptIn: boolean;
  notes: string | null;
}

function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function validateCsvRows(
  csvText: string,
  mappingInput?: z.infer<typeof csvPreviewSchema>['mapping']
) {
  const mapping = {
    name: mappingInput?.name || 'name',
    parentName: mappingInput?.parentName || 'parent_name',
    parentPhone: mappingInput?.parentPhone || 'parent_phone',
    classGrade: mappingInput?.classGrade || 'class_grade',
    monthlyFee: mappingInput?.monthlyFee || 'monthly_fee',
    batchName: mappingInput?.batchName || 'batch',
    whatsappOptIn: mappingInput?.whatsappOptIn || 'whatsapp_opt_in',
    notes: mappingInput?.notes || 'notes'
  };

  let records: Array<Record<string, string>>;
  try {
    records = parse(csvText, {
      columns: true,
      skip_empty_lines: true,
      trim: true
    }) as Array<Record<string, string>>;
  } catch (err) {
    throw new AppError(
      400,
      'INVALID_CSV',
      `Failed to parse CSV: ${err instanceof Error ? err.message : 'Malformed CSV'}`
    );
  }

  const headers = records.length > 0 ? Object.keys(records[0]) : [];
  const validRows: ValidatedCsvRow[] = [];
  const errors: Array<{ rowNumber: number; raw: Record<string, string>; reasons: string[] }> = [];

  records.forEach((raw, idx) => {
    const rowNumber = idx + 2;
    const reasons: string[] = [];

    const name = (raw[mapping.name] ?? '').trim();
    const parentName = (raw[mapping.parentName] ?? '').trim() || null;
    const rawPhone = (raw[mapping.parentPhone] ?? '').trim();
    const classGrade = (raw[mapping.classGrade] ?? '').trim() || null;
    const rawFee = (raw[mapping.monthlyFee] ?? '').trim();
    const batchName = (raw[mapping.batchName] ?? '').trim() || null;
    const rawOptIn = (raw[mapping.whatsappOptIn] ?? 'true').trim().toLowerCase();
    const notes = (raw[mapping.notes] ?? '').trim() || null;

    if (name.length < 2) {
      reasons.push('Student name is required (min 2 chars)');
    }
    if (!rawPhone || !isValidIndianPhone(rawPhone)) {
      reasons.push(`Invalid 10-digit Indian phone number: "${rawPhone || '(empty)'}"`);
    }

    let monthlyFee: number | null = null;
    if (rawFee !== '') {
      const parsedFee = Number(rawFee);
      if (!Number.isInteger(parsedFee) || parsedFee < 0) {
        reasons.push(`Invalid fee amount: "${rawFee}"`);
      } else {
        monthlyFee = parsedFee;
      }
    }

    if (reasons.length > 0) {
      errors.push({ rowNumber, raw, reasons });
    } else {
      validRows.push({
        rowNumber,
        name,
        parentName,
        parentPhone: normalizeIndianPhone(rawPhone),
        classGrade,
        monthlyFee,
        batchName,
        whatsappOptIn: !['false', '0', 'no', 'n'].includes(rawOptIn),
        notes
      });
    }
  });

  return {
    headers,
    totalRows: records.length,
    validCount: validRows.length,
    invalidCount: errors.length,
    validRows,
    errors
  };
}

export function createStudentRouter(): Router {
  const router = Router();
  router.use(authenticate);
  router.use(requireRole('owner', 'admin'));

  router.get('/', async (req, res, next) => {
    try {
      const instituteId = req.auth!.instituteId;
      const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
      const batchId = typeof req.query.batchId === 'string' ? req.query.batchId.trim() : '';
      const status = typeof req.query.status === 'string' ? req.query.status.trim() : '';
      const cursor = typeof req.query.cursor === 'string' ? req.query.cursor.trim() : '';
      const limit = Math.min(Math.max(Number(req.query.limit || 50), 1), 200);

      const filter: Record<string, unknown> = { instituteId };
      if (status === 'active' || status === 'inactive') {
        filter.status = status;
      }
      if (batchId && isValidObjectId(batchId)) {
        filter.batchIds = batchId;
      }
      if (search) {
        const rx = new RegExp(escapeRegex(search), 'i');
        filter.$or = [
          { name: rx },
          { parentPhone: rx },
          { studentCode: rx },
          { parentName: rx }
        ];
      }
      if (cursor && isValidObjectId(cursor)) {
        filter._id = { $lt: cursor };
      }

      const rows = await StudentModel.find(filter)
        .populate('batchIds', 'name subject')
        .sort({ _id: -1 })
        .limit(limit + 1);

      const hasMore = rows.length > limit;
      const items = hasMore ? rows.slice(0, limit) : rows;
      const nextCursor = hasMore ? items[items.length - 1].id : null;

      const studentIds = items.map((s) => s._id);
      const dues = await FeeDueModel.find({
        instituteId,
        studentId: { $in: studentIds }
      });

      const duesByStudent = new Map<string, typeof dues>();
      for (const d of dues) {
        const sid = String(d.studentId);
        const list = duesByStudent.get(sid) ?? [];
        list.push(d);
        duesByStudent.set(sid, list);
      }

      const today = toUtcDateOnly(new Date());
      const data = items.map((s) => {
        const sDues = duesByStudent.get(s.id) ?? [];
        const totalFees = sDues.reduce((sum, d) => sum + d.amount, 0);
        const totalPaid = sDues.reduce((sum, d) => sum + d.paidAmount, 0);
        const totalPending = totalFees - totalPaid;
        const totalOverdue = sDues
          .filter((d) => d.paidAmount < d.amount && d.dueDate < today)
          .reduce((sum, d) => sum + (d.amount - d.paidAmount), 0);

        const obj = s.toJSON() as Record<string, unknown>;
        const populatedBatches = Array.isArray(obj.batchIds)
          ? (obj.batchIds as Array<{ id: string; name: string; subject: string }>)
          : [];

        return {
          ...obj,
          batches: populatedBatches,
          feeSummary: {
            totalFees,
            totalPaid,
            totalPending,
            totalOverdue
          }
        };
      });

      res.json({
        success: true,
        data,
        meta: { nextCursor }
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/', requireActiveSubscription, async (req, res, next) => {
    try {
      const input = createStudentSchema.parse(req.body);
      const instituteId = req.auth!.instituteId;
      const parentPhone = normalizeIndianPhone(input.parentPhone);

      const tier = (req.institute!.plan as PlanTier) || 'trial';
      const planDef = PLAN_CATALOG[tier] ?? PLAN_CATALOG.trial;
      if (planDef.maxStudents !== null) {
        const activeCount = await StudentModel.countDocuments({ instituteId, status: 'active' });
        if (activeCount >= planDef.maxStudents) {
          throw new AppError(
            403,
            'PLAN_STUDENT_LIMIT_REACHED',
            `Your ${planDef.name} plan allows up to ${planDef.maxStudents} active students. Please upgrade your plan to admit more.`
          );
        }
      }

      if (input.batchIds.length > 0) {
        if (input.batchIds.some((id) => !isValidObjectId(id))) {
          throw new AppError(400, 'INVALID_BATCHES', 'Invalid batch ID');
        }
        const validBatches = await BatchModel.countDocuments({
          _id: { $in: input.batchIds },
          instituteId
        });
        if (validBatches !== input.batchIds.length) {
          throw new AppError(400, 'INVALID_BATCHES', 'One or more selected batches do not belong to this institute');
        }
      }

      const inst = await InstituteModel.findOneAndUpdate(
        { _id: instituteId },
        { $inc: { nextStudentSeq: 1 } },
        { new: false }
      );
      const seq = inst?.nextStudentSeq ?? 1;
      const year = new Date().getUTCFullYear();
      const studentCode = `STU-${year}-${String(seq).padStart(4, '0')}`;

      const student = await StudentModel.create({
        instituteId,
        studentCode,
        name: input.name.trim(),
        parentName: input.parentName?.trim() || null,
        parentPhone,
        whatsappOptIn: input.whatsappOptIn,
        whatsappOptInAt: input.whatsappOptIn ? new Date() : null,
        classGrade: input.classGrade?.trim() || null,
        photoUrl: input.photoUrl?.trim() || null,
        admissionDate: input.admissionDate ? toUtcDateOnly(input.admissionDate) : new Date(),
        monthlyFee: input.monthlyFee ?? input.feePlan?.totalAmount ?? null,
        notes: input.notes?.trim() || null,
        status: 'active',
        batchIds: input.batchIds
      });

      if (input.feePlan) {
        const schedule = generateInstallmentSchedule(
          input.feePlan.totalAmount,
          input.feePlan.installments,
          input.feePlan.frequency as FeeFrequency,
          input.feePlan.startDate
        );
        const plan = await FeePlanModel.create({
          instituteId,
          studentId: student._id,
          title: input.feePlan.title?.trim() || 'Tuition Fee Plan',
          totalAmount: input.feePlan.totalAmount,
          installments: schedule.length,
          frequency: input.feePlan.frequency,
          startDate: toUtcDateOnly(input.feePlan.startDate)
        });
        const today = toUtcDateOnly(new Date());
        await FeeDueModel.insertMany(
          schedule.map((item) => ({
            instituteId,
            feePlanId: plan._id,
            studentId: student._id,
            installmentNo: item.installmentNo,
            dueDate: item.dueDate,
            amount: item.amount,
            paidAmount: 0,
            status: computeDueStatus(item.amount, 0, item.dueDate, today)
          }))
        );
      }

      res.status(201).json({ success: true, data: student.toJSON() });
    } catch (err) {
      next(err);
    }
  });

  router.get('/:id', async (req, res, next) => {
    try {
      const instituteId = req.auth!.instituteId;
      const studentId = String(req.params.id);
      if (!isValidObjectId(studentId)) {
        throw new AppError(404, 'STUDENT_NOT_FOUND', 'Student not found');
      }

      const student = await StudentModel.findOne({ _id: studentId, instituteId }).populate(
        'batchIds'
      );
      if (!student) {
        throw new AppError(404, 'STUDENT_NOT_FOUND', 'Student not found');
      }

      const [ledger, recentAttendance, recentMessages] = await Promise.all([
        getStudentLedgerSummary(instituteId, student.id),
        AttendanceModel.find({ instituteId, studentId: student._id })
          .populate('batchId', 'name')
          .sort({ date: -1 })
          .limit(30),
        MessageModel.find({ instituteId, studentId: student._id })
          .sort({ createdAt: -1 })
          .limit(20)
      ]);

      const studentJson = student.toJSON() as Record<string, unknown>;
      const batches = Array.isArray(studentJson.batchIds) ? studentJson.batchIds : [];

      res.json({
        success: true,
        data: {
          student: {
            ...studentJson,
            batches
          },
          ledger,
          recentAttendance: recentAttendance.map((a) => {
            const obj = a.toJSON() as Record<string, unknown>;
            if (obj.batchId && typeof obj.batchId === 'object') {
              obj.batch = obj.batchId;
            }
            return obj;
          }),
          recentMessages: recentMessages.map((m) => m.toJSON())
        }
      });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/:id', async (req, res, next) => {
    try {
      const instituteId = req.auth!.instituteId;
      const studentId = String(req.params.id);
      if (!isValidObjectId(studentId)) {
        throw new AppError(404, 'STUDENT_NOT_FOUND', 'Student not found');
      }
      const input = updateStudentSchema.parse(req.body);

      const existing = await StudentModel.findOne({ _id: studentId, instituteId });
      if (!existing) {
        throw new AppError(404, 'STUDENT_NOT_FOUND', 'Student not found');
      }

      if (input.batchIds) {
        if (input.batchIds.some((id) => !isValidObjectId(id))) {
          throw new AppError(400, 'INVALID_BATCHES', 'Invalid batch ID');
        }
        const validBatches = await BatchModel.countDocuments({
          _id: { $in: input.batchIds },
          instituteId
        });
        if (validBatches !== input.batchIds.length) {
          throw new AppError(400, 'INVALID_BATCHES', 'One or more batches are invalid');
        }
      }

      const updateFields: Record<string, unknown> = {};
      if (input.name !== undefined) updateFields.name = input.name.trim();
      if (input.parentName !== undefined) updateFields.parentName = input.parentName?.trim() || null;
      if (input.parentPhone !== undefined)
        updateFields.parentPhone = normalizeIndianPhone(input.parentPhone);
      if (input.whatsappOptIn !== undefined) {
        updateFields.whatsappOptIn = input.whatsappOptIn;
        updateFields.whatsappOptInAt = input.whatsappOptIn ? new Date() : null;
      }
      if (input.classGrade !== undefined) updateFields.classGrade = input.classGrade?.trim() || null;
      if (input.photoUrl !== undefined) updateFields.photoUrl = input.photoUrl?.trim() || null;
      if (input.monthlyFee !== undefined) updateFields.monthlyFee = input.monthlyFee;
      if (input.notes !== undefined) updateFields.notes = input.notes?.trim() || null;
      if (input.status !== undefined) updateFields.status = input.status;
      if (input.batchIds !== undefined) updateFields.batchIds = input.batchIds;

      const updated = await StudentModel.findByIdAndUpdate(
        existing._id,
        { $set: updateFields },
        { new: true }
      );

      res.json({ success: true, data: updated?.toJSON() });
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/deactivate', async (req, res, next) => {
    try {
      const studentId = String(req.params.id);
      if (!isValidObjectId(studentId)) {
        throw new AppError(404, 'STUDENT_NOT_FOUND', 'Student not found');
      }
      const updated = await StudentModel.findOneAndUpdate(
        { _id: studentId, instituteId: req.auth!.instituteId },
        { $set: { status: 'inactive' } },
        { new: true }
      );
      if (!updated) {
        throw new AppError(404, 'STUDENT_NOT_FOUND', 'Student not found');
      }
      res.json({ success: true, data: updated.toJSON() });
    } catch (err) {
      next(err);
    }
  });

  router.post('/import/preview', requireActiveSubscription, async (req, res, next) => {
    try {
      const body = csvPreviewSchema.parse(req.body);
      const preview = validateCsvRows(body.csvText, body.mapping);
      res.json({
        success: true,
        data: {
          headers: preview.headers,
          totalRows: preview.totalRows,
          validCount: preview.validCount,
          invalidCount: preview.invalidCount,
          errors: preview.errors,
          sampleValidRows: preview.validRows.slice(0, 20)
        }
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/import/commit', requireActiveSubscription, async (req, res, next) => {
    try {
      const body = csvPreviewSchema.parse(req.body);
      const instituteId = req.auth!.instituteId;
      const preview = validateCsvRows(body.csvText, body.mapping);

      if (preview.validRows.length === 0) {
        throw new AppError(400, 'NO_VALID_ROWS', 'No valid student rows found to import');
      }

      const tier = (req.institute!.plan as PlanTier) || 'trial';
      const planDef = PLAN_CATALOG[tier] ?? PLAN_CATALOG.trial;
      if (planDef.maxStudents !== null) {
        const activeCount = await StudentModel.countDocuments({ instituteId, status: 'active' });
        if (activeCount + preview.validRows.length > planDef.maxStudents) {
          throw new AppError(
            403,
            'PLAN_STUDENT_LIMIT_REACHED',
            `Importing ${preview.validRows.length} students would exceed your ${planDef.name} plan cap of ${planDef.maxStudents}.`
          );
        }
      }

      const batches = await BatchModel.find({ instituteId });
      const batchByName = new Map(batches.map((b) => [b.name.toLowerCase(), b._id]));
      const year = new Date().getUTCFullYear();

      const inst = await InstituteModel.findOneAndUpdate(
        { _id: instituteId },
        { $inc: { nextStudentSeq: preview.validRows.length } },
        { new: false }
      );
      let seq = inst?.nextStudentSeq ?? 1;

      const docsToInsert = preview.validRows.map((row) => {
        const studentCode = `STU-${year}-${String(seq).padStart(4, '0')}`;
        seq++;
        const matchedBatchId = row.batchName ? batchByName.get(row.batchName.toLowerCase()) : undefined;
        return {
          instituteId,
          studentCode,
          name: row.name,
          parentName: row.parentName,
          parentPhone: row.parentPhone,
          whatsappOptIn: row.whatsappOptIn,
          whatsappOptInAt: row.whatsappOptIn ? new Date() : null,
          classGrade: row.classGrade,
          monthlyFee: row.monthlyFee,
          notes: row.notes,
          status: 'active',
          batchIds: matchedBatchId ? [matchedBatchId] : []
        };
      });

      await StudentModel.insertMany(docsToInsert);

      res.status(201).json({
        success: true,
        data: {
          importedCount: preview.validRows.length,
          skippedInvalidCount: preview.invalidCount,
          errors: preview.errors
        }
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
