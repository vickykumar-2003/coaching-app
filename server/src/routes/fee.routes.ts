import { Router } from 'express';
import { z } from 'zod';
import { buildWaMeUrl, formatInr, type FeeFrequency, type PaymentMethod } from '../shared/constants.js';
import { env } from '../config/env.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import { AppError } from '../middleware/errorHandler.js';
import {
  FeeDueModel,
  InstituteModel,
  PaymentModel,
  StudentModel,
  isValidObjectId
} from '../models/index.js';
import {
  createFeePlanForStudent,
  getStudentLedgerSummary,
  recordPaymentTransaction,
  refreshOverdueStatuses,
  toUtcDateOnly
} from '../services/fee.service.js';
import { generateReceiptPdfBuffer } from '../services/pdf.service.js';
import { prepareAndLogWhatsAppMessage } from '../services/whatsapp.service.js';
import type { JobQueueManager } from '../services/queue.service.js';

const createPlanSchema = z.object({
  studentId: z.string().min(1),
  title: z.string().max(100).optional(),
  totalAmount: z.number().int().positive(),
  installments: z.number().int().min(1).max(60).default(1),
  frequency: z.enum(['monthly', 'quarterly', 'one_time']).default('monthly'),
  startDate: z.string(),
  forceReplace: z.boolean().optional().default(false)
});

const collectPaymentSchema = z.object({
  studentId: z.string().min(1),
  amount: z.number().int().positive(),
  method: z.enum(['cash', 'upi', 'bank', 'cheque']),
  reference: z.string().max(120).optional().nullable(),
  specificDueId: z.string().optional().nullable(),
  sendWhatsAppReceipt: z.boolean().optional().default(true)
});

export function createFeeRouter(queue: JobQueueManager): Router {
  const router = Router();

  router.use(authenticate);
  router.use(requireRole('owner', 'admin'));

  router.get('/dues', async (req, res, next) => {
    try {
      const instituteId = req.auth!.instituteId;
      await refreshOverdueStatuses(instituteId);

      const status = typeof req.query.status === 'string' ? req.query.status : '';
      const batchId = typeof req.query.batchId === 'string' ? req.query.batchId : '';
      const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
      const limit = Math.min(Math.max(Number(req.query.limit || 100), 1), 500);

      let studentIdsFilter: string[] | null = null;
      if (search || batchId) {
        const stQuery: Record<string, unknown> = { instituteId };
        if (batchId && isValidObjectId(batchId)) stQuery.batchIds = batchId;
        if (search) {
          const rx = new RegExp(search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
          stQuery.$or = [{ name: rx }, { parentPhone: rx }, { studentCode: rx }];
        }
        const matched = await StudentModel.find(stQuery, '_id');
        studentIdsFilter = matched.map((m) => m.id);
      }

      const duesQuery: Record<string, unknown> = {
        instituteId,
        status: status ? status : { $in: ['pending', 'partial', 'overdue'] }
      };
      if (studentIdsFilter !== null) {
        duesQuery.studentId = { $in: studentIdsFilter };
      }

      const dues = await FeeDueModel.find(duesQuery)
        .populate('studentId', 'studentCode name parentName parentPhone whatsappOptIn status')
        .sort({ dueDate: 1, installmentNo: 1 })
        .limit(limit);

      res.json({
        success: true,
        data: dues.map((d) => {
          const obj = d.toJSON() as Record<string, unknown>;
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

  router.post('/plans', async (req, res, next) => {
    try {
      const input = createPlanSchema.parse(req.body);
      const plan = await createFeePlanForStudent({
        instituteId: req.auth!.instituteId,
        studentId: input.studentId,
        userId: req.auth!.userId,
        title: input.title,
        totalAmount: input.totalAmount,
        installments: input.installments,
        frequency: input.frequency as FeeFrequency,
        startDate: input.startDate,
        forceReplace: input.forceReplace
      });
      res.status(201).json({ success: true, data: plan });
    } catch (err) {
      next(err);
    }
  });

  router.get('/students/:studentId', async (req, res, next) => {
    try {
      const studentId = String(req.params.studentId);
      if (!isValidObjectId(studentId)) {
        throw new AppError(404, 'STUDENT_NOT_FOUND', 'Student not found');
      }
      const student = await StudentModel.findOne({
        _id: studentId,
        instituteId: req.auth!.instituteId
      });
      if (!student) {
        throw new AppError(404, 'STUDENT_NOT_FOUND', 'Student not found');
      }
      const ledger = await getStudentLedgerSummary(req.auth!.instituteId, student.id);
      res.json({ success: true, data: ledger });
    } catch (err) {
      next(err);
    }
  });

  router.post('/payments', async (req, res, next) => {
    try {
      const input = collectPaymentSchema.parse(req.body);
      const result = await recordPaymentTransaction({
        instituteId: req.auth!.instituteId,
        studentId: input.studentId,
        amount: input.amount,
        method: input.method as PaymentMethod,
        reference: input.reference,
        collectedBy: req.auth!.userId,
        specificDueId: input.specificDueId
      });

      let whatsappStatus: { queued: boolean; blockedReason?: string; messageId?: string } = {
        queued: false
      };

      if (input.sendWhatsAppReceipt) {
        const prepared = await prepareAndLogWhatsAppMessage({
          instituteId: req.auth!.instituteId,
          studentId: input.studentId,
          template: 'fee_receipt',
          variables: {
            amount: input.amount,
            student_name: result.student.name,
            receipt_no: result.payment.receiptNo
          }
        });
        if (prepared.queued && prepared.message) {
          await queue.enqueue('send_whatsapp', { messageId: prepared.message.id });
          whatsappStatus = { queued: true, messageId: prepared.message.id };
        } else {
          whatsappStatus = { queued: false, blockedReason: prepared.blockedReason };
        }
      }

      res.status(201).json({
        success: true,
        data: {
          payment: result.payment,
          allocations: result.allocations,
          whatsapp: whatsappStatus
        }
      });
    } catch (err) {
      next(err);
    }
  });

  router.get('/payments', async (req, res, next) => {
    try {
      const limit = Math.min(Math.max(Number(req.query.limit || 50), 1), 200);
      const payments = await PaymentModel.find({ instituteId: req.auth!.instituteId })
        .populate('studentId', 'studentCode name parentPhone whatsappOptIn')
        .populate('collectedBy', 'name')
        .sort({ paidAt: -1 })
        .limit(limit);

      res.json({
        success: true,
        data: payments.map((p) => {
          const obj = p.toJSON() as Record<string, unknown>;
          if (obj.studentId && typeof obj.studentId === 'object') {
            obj.student = obj.studentId;
          }
          if (obj.collectedBy && typeof obj.collectedBy === 'object') {
            obj.collector = obj.collectedBy;
          }
          return obj;
        })
      });
    } catch (err) {
      next(err);
    }
  });

  async function loadReceiptPayload(instituteId: string, paymentId: string) {
    if (!isValidObjectId(paymentId)) {
      throw new AppError(404, 'PAYMENT_NOT_FOUND', 'Payment receipt not found');
    }
    const payment = await PaymentModel.findOne({ _id: paymentId, instituteId })
      .populate('collectedBy', 'name');
    if (!payment) {
      throw new AppError(404, 'PAYMENT_NOT_FOUND', 'Payment receipt not found');
    }

    const [institute, student, allDues, allocDues] = await Promise.all([
      InstituteModel.findById(instituteId),
      StudentModel.findById(payment.studentId).populate('batchIds', 'name'),
      FeeDueModel.find({ instituteId, studentId: payment.studentId }),
      FeeDueModel.find({ _id: { $in: payment.allocations.map((a) => a.feeDueId) } })
    ]);

    if (!institute || !student) {
      throw new AppError(404, 'PAYMENT_NOT_FOUND', 'Receipt data incomplete');
    }

    const dueMap = new Map(allocDues.map((d) => [d.id, d]));
    const remainingBalance = allDues.reduce((s, d) => s + (d.amount - d.paidAmount), 0);
    const collectorPop = payment.collectedBy as unknown as { name?: string } | null;
    const studentJson = student.toJSON() as Record<string, unknown>;
    const batches = Array.isArray(studentJson.batchIds)
      ? (studentJson.batchIds as Array<{ name: string }>).map((b) => b.name)
      : [];

      const shareText = `Fee Receipt ${payment.receiptNo}: Received ${formatInr(payment.amount)} for ${student.name} (${student.studentCode}). Remaining balance: ${formatInr(remainingBalance)}. — ${institute.name}`;
      return {
        receiptNo: payment.receiptNo,
        paidAt: payment.paidAt,
        amount: payment.amount,
        method: payment.method,
        reference: payment.reference,
        institute: {
          name: institute.name,
          address: institute.address,
          city: institute.city,
          phone: institute.phone
        },
        student: {
          id: student.id,
          studentCode: student.studentCode,
          name: student.name,
          parentName: student.parentName,
          parentPhone: student.parentPhone,
          classGrade: student.classGrade,
          whatsappOptIn: student.whatsappOptIn,
          batches
        },
        collectorName: collectorPop?.name ?? null,
        allocations: payment.allocations.map((a) => {
          const d = dueMap.get(String(a.feeDueId));
          return {
            installmentNo: d?.installmentNo ?? 1,
            dueDate: d?.dueDate ?? payment.paidAt,
            allocatedAmount: a.amount
          };
        }),
        remainingBalance,
        formattedAmount: formatInr(payment.amount),
        whatsappShareText: shareText,
        waMeUrl: buildWaMeUrl(student.parentPhone, shareText)
      };
  }

  router.get('/payments/:paymentId/receipt', async (req, res, next) => {
    try {
      const payload = await loadReceiptPayload(req.auth!.instituteId, String(req.params.paymentId));
      res.json({ success: true, data: payload });
    } catch (err) {
      next(err);
    }
  });

  router.get('/payments/:paymentId/receipt.pdf', async (req, res, next) => {
    try {
      const payload = await loadReceiptPayload(req.auth!.instituteId, String(req.params.paymentId));
      const buffer = await generateReceiptPdfBuffer(payload);
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `inline; filename="${payload.receiptNo}.pdf"`);
      res.send(buffer);
    } catch (err) {
      next(err);
    }
  });

  router.post('/payments/:paymentId/send-receipt', async (req, res, next) => {
    try {
      const payload = await loadReceiptPayload(req.auth!.instituteId, String(req.params.paymentId));
      const prepared = await prepareAndLogWhatsAppMessage({
        instituteId: req.auth!.instituteId,
        studentId: payload.student.id,
        template: 'fee_receipt',
        variables: {
          amount: payload.amount,
          student_name: payload.student.name,
          receipt_no: payload.receiptNo
        }
      });

      if (!prepared.queued || !prepared.message) {
        throw new AppError(
          400,
          'WHATSAPP_BLOCKED',
          prepared.blockedReason || 'Unable to send WhatsApp receipt'
        );
      }

      await queue.enqueue('send_whatsapp', { messageId: prepared.message.id });
      res.json({
        success: true,
        data: {
          ...prepared.message,
          waMeUrl: buildWaMeUrl(payload.student.parentPhone, prepared.message.body),
          mode: env.whatsappMode
        }
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/refresh-overdue', async (req, res, next) => {
    try {
      const updated = await refreshOverdueStatuses(req.auth!.instituteId);
      const today = toUtcDateOnly(new Date());
      res.json({
        success: true,
        data: { updatedCount: updated, asOf: today.toISOString().slice(0, 10) }
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
