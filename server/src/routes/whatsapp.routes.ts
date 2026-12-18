import { Router } from 'express';
import { z } from 'zod';
import { WHATSAPP_TEMPLATES, buildWaMeUrl } from '../shared/constants.js';
import { env } from '../config/env.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import { AppError } from '../middleware/errorHandler.js';
import {
  FeeDueModel,
  InstituteModel,
  MessageModel,
  StudentModel,
  isValidObjectId
} from '../models/index.js';
import { formatIsoDate, refreshOverdueStatuses, toUtcDateOnly } from '../services/fee.service.js';
import { prepareAndLogWhatsAppMessage } from '../services/whatsapp.service.js';
import type { JobQueueManager } from '../services/queue.service.js';

export function createWhatsappRouter(queue: JobQueueManager): Router {
  const router = Router();
  router.use(authenticate);
  router.use(requireRole('owner', 'admin'));

  router.get('/templates', (_req, res) => {
    res.json({
      success: true,
      data: Object.values(WHATSAPP_TEMPLATES)
    });
  });

  router.get('/messages', async (req, res, next) => {
    try {
      const status = typeof req.query.status === 'string' ? req.query.status : '';
      const limit = Math.min(Math.max(Number(req.query.limit || 100), 1), 300);

      const messages = await MessageModel.find({
        instituteId: req.auth!.instituteId,
        ...(status ? { status } : {})
      })
        .populate('studentId', 'studentCode name parentPhone')
        .sort({ createdAt: -1 })
        .limit(limit);

      res.json({
        success: true,
        data: messages.map((m) => {
          const obj = m.toJSON() as Record<string, unknown>;
          if (obj.studentId && typeof obj.studentId === 'object') {
            obj.student = obj.studentId;
          }
          return obj;
        })
      });
    } catch (err) {
      next(err);
    }
  });

  router.get('/stats', async (req, res, next) => {
    try {
      const instituteId = req.auth!.instituteId;
      const now = new Date();
      const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));

      const [monthMessages, institute] = await Promise.all([
        MessageModel.find({ instituteId, createdAt: { $gte: monthStart } }, 'status cost'),
        InstituteModel.findById(instituteId)
      ]);
      if (!institute) throw new AppError(404, 'INSTITUTE_NOT_FOUND', 'Institute not found');

      const billable = monthMessages.filter((m) =>
        ['sent', 'delivered', 'read'].includes(m.status)
      );
      const totalSpendInr = Number(billable.reduce((s, m) => s + m.cost, 0).toFixed(2));

      res.json({
        success: true,
        data: {
          totalThisMonth: monthMessages.length,
          sentCount: billable.length,
          queuedCount: monthMessages.filter((m) => m.status === 'queued').length,
          failedCount: monthMessages.filter((m) => m.status === 'failed').length,
          cancelledCount: monthMessages.filter((m) => m.status === 'cancelled').length,
          totalSpendInr,
          dailyLimit: institute.whatsappDailyLimit,
          freeCreditsTotal: institute.whatsappFreeCredits
        }
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/send-reminder', async (req, res, next) => {
    try {
      const body = z.object({ studentId: z.string().min(1) }).parse(req.body);
      const instituteId = req.auth!.instituteId;
      if (!isValidObjectId(body.studentId)) {
        throw new AppError(404, 'STUDENT_NOT_FOUND', 'Student not found');
      }

      await refreshOverdueStatuses(instituteId);

      const student = await StudentModel.findOne({ _id: body.studentId, instituteId });
      if (!student) {
        throw new AppError(404, 'STUDENT_NOT_FOUND', 'Student not found');
      }

      if (!student.whatsappOptIn) {
        throw new AppError(
          400,
          'WHATSAPP_OPT_IN_REQUIRED',
          'Cannot send WhatsApp message: parent has not opted in to WhatsApp notifications on the admission form.'
        );
      }

      const unpaidDues = await FeeDueModel.find({
        instituteId,
        studentId: student._id,
        status: { $in: ['pending', 'partial', 'overdue'] }
      }).sort({ dueDate: 1 });

      if (unpaidDues.length === 0) {
        throw new AppError(400, 'NO_UNPAID_DUES', 'This student has no pending dues to remind about');
      }

      const today = toUtcDateOnly(new Date());
      const hasOverdue = unpaidDues.some((d) => d.dueDate < today);
      const totalPending = unpaidDues.reduce((s, d) => s + (d.amount - d.paidAmount), 0);
      const oldestDueDate = formatIsoDate(unpaidDues[0].dueDate);

      const template = hasOverdue ? 'fee_overdue' : 'fee_due_soon';
      const upiLink = req.institute?.upiId
        ? `upi://pay?pa=${encodeURIComponent(req.institute.upiId)}&pn=${encodeURIComponent(req.institute.name)}&am=${totalPending}&cu=INR`
        : 'Pay at institute office';

      const prepared = await prepareAndLogWhatsAppMessage({
        instituteId,
        studentId: student.id,
        template,
        variables:
          template === 'fee_overdue'
            ? {
                student_name: student.name,
                amount: totalPending,
                due_date: oldestDueDate
              }
            : {
                parent_name: student.parentName || 'Parent',
                student_name: student.name,
                amount: totalPending,
                due_date: oldestDueDate,
                link: upiLink
              }
      });

      if (!prepared.queued || !prepared.message) {
        throw new AppError(
          400,
          'WHATSAPP_BLOCKED',
          prepared.blockedReason || 'Unable to send WhatsApp reminder'
        );
      }

      await FeeDueModel.updateMany(
        { _id: { $in: unpaidDues.map((d) => d._id) } },
        { $set: { lastReminderAt: new Date() } }
      );

      await queue.enqueue('send_whatsapp', { messageId: prepared.message.id });

      res.status(201).json({
        success: true,
        data: {
          ...prepared.message,
          recipientPhone: student.parentPhone,
          waMeUrl: buildWaMeUrl(student.parentPhone, prepared.message.body),
          mode: env.whatsappMode
        }
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/run-daily-reminders', requireRole('owner'), async (req, res, next) => {
    try {
      const result = await queue.runDailyFeeReminders(req.auth!.instituteId);
      res.json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
