import { Router } from 'express';
import { authenticate, requirePlanFeature, requireRole } from '../middleware/auth.js';
import { AppError } from '../middleware/errorHandler.js';
import {
  AttendanceModel,
  BatchModel,
  FeeDueModel,
  MessageModel,
  PaymentModel,
  StudentModel,
  isValidObjectId
} from '../models/index.js';
import { formatIsoDate, refreshOverdueStatuses, toUtcDateOnly } from '../services/fee.service.js';
import {
  generateAttendanceExcelBuffer,
  generateCollectionExcelBuffer,
  generateDuesExcelBuffer
} from '../services/excel.service.js';

export function createDashboardRouter(): Router {
  const router = Router();
  router.use(authenticate);

  router.get('/owner', requireRole('owner', 'admin'), async (req, res, next) => {
    try {
      const instituteId = req.auth!.instituteId;
      await refreshOverdueStatuses(instituteId);

      const now = new Date();
      const todayDate = toUtcDateOnly(now);
      const todayStart = new Date(
        Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 0, 0, 0)
      );
      const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1, 0, 0, 0));

      const [
        totalActiveStudents,
        allDues,
        paymentsThisMonth,
        paymentsToday,
        batches,
        activeStudentsList,
        attendanceToday,
        monthMessages,
        recentPayments
      ] = await Promise.all([
        StudentModel.countDocuments({ instituteId, status: 'active' }),
        FeeDueModel.find({
          instituteId,
          status: { $in: ['pending', 'partial', 'overdue'] }
        }).populate('studentId', 'studentCode name parentName parentPhone whatsappOptIn status'),
        PaymentModel.find({ instituteId, paidAt: { $gte: monthStart } }, 'amount'),
        PaymentModel.find({ instituteId, paidAt: { $gte: todayStart } }, 'amount'),
        BatchModel.find({ instituteId, isActive: true })
          .populate('teacherId', 'name')
          .sort({ startTime: 1 }),
        StudentModel.find({ instituteId, status: 'active' }, 'batchIds'),
        AttendanceModel.find({ instituteId, date: todayDate }, 'batchId studentId status'),
        MessageModel.find(
          {
            instituteId,
            createdAt: { $gte: monthStart },
            status: { $in: ['sent', 'delivered', 'read'] }
          },
          'cost'
        ),
        PaymentModel.find({ instituteId })
          .populate('studentId', 'name studentCode')
          .sort({ paidAt: -1 })
          .limit(5)
      ]);

      const pendingDues = allDues.reduce((s, d) => s + (d.amount - d.paidAmount), 0);
      const overdueAmount = allDues
        .filter((d) => d.dueDate < todayDate)
        .reduce((s, d) => s + (d.amount - d.paidAmount), 0);

      const batchStudentCounts = new Map<string, number>();
      for (const s of activeStudentsList) {
        for (const bId of s.batchIds) {
          const key = String(bId);
          batchStudentCounts.set(key, (batchStudentCounts.get(key) ?? 0) + 1);
        }
      }

      const markedBatchIds = new Set(attendanceToday.map((a) => String(a.batchId)));
      const unmarkedBatchesToday = batches
        .filter((b) => (batchStudentCounts.get(b.id) ?? 0) > 0 && !markedBatchIds.has(b.id))
        .map((b) => {
          const tPop = b.teacherId as unknown as { name?: string } | null;
          return {
            id: b.id,
            name: b.name,
            subject: b.subject,
            startTime: b.startTime,
            teacherName: tPop?.name || 'Unassigned',
            studentCount: batchStudentCounts.get(b.id) ?? 0
          };
        });

      const presentToday = attendanceToday.filter(
        (a) => a.status === 'present' || a.status === 'late'
      ).length;
      const absentToday = attendanceToday.filter((a) => a.status === 'absent').length;
      const totalMarkedToday = attendanceToday.length;
      const todayAttendancePct =
        totalMarkedToday > 0 ? Math.round((presentToday / totalMarkedToday) * 100) : 0;

      const defaulterMap = new Map<
        string,
        {
          studentId: string;
          studentCode: string;
          name: string;
          parentPhone: string;
          whatsappOptIn: boolean;
          pendingAmount: number;
          overdueAmount: number;
          oldestDueDate: string;
        }
      >();

      for (const due of allDues) {
        const st = due.studentId as unknown as {
          id?: string;
          _id?: unknown;
          studentCode: string;
          name: string;
          parentPhone: string;
          whatsappOptIn: boolean;
          status: string;
        } | null;
        if (!st || st.status !== 'active') continue;
        const sid = st.id || String(st._id);
        const rem = due.amount - due.paidAmount;
        if (rem <= 0) continue;
        const isOverdue = due.dueDate < todayDate;
        const dStr = formatIsoDate(due.dueDate);

        const existing = defaulterMap.get(sid);
        if (!existing) {
          defaulterMap.set(sid, {
            studentId: sid,
            studentCode: st.studentCode,
            name: st.name,
            parentPhone: st.parentPhone,
            whatsappOptIn: st.whatsappOptIn,
            pendingAmount: rem,
            overdueAmount: isOverdue ? rem : 0,
            oldestDueDate: dStr
          });
        } else {
          existing.pendingAmount += rem;
          if (isOverdue) existing.overdueAmount += rem;
          if (dStr < existing.oldestDueDate) existing.oldestDueDate = dStr;
        }
      }

      const topDefaulters = Array.from(defaulterMap.values())
        .sort((a, b) => b.overdueAmount - a.overdueAmount || b.pendingAmount - a.pendingAmount)
        .slice(0, 10);

      res.json({
        success: true,
        data: {
          cards: {
            totalActiveStudents,
            feesCollectedToday: paymentsToday.reduce((s, p) => s + p.amount, 0),
            feesCollectedThisMonth: paymentsThisMonth.reduce((s, p) => s + p.amount, 0),
            pendingDues,
            overdueAmount,
            todayAttendancePct,
            studentsPresentToday: presentToday,
            studentsAbsentToday: absentToday,
            batchesRunToday: markedBatchIds.size,
            totalBatches: batches.length,
            whatsappSpendThisMonth: Number(
              monthMessages.reduce((s, m) => s + m.cost, 0).toFixed(2)
            ),
            whatsappMessagesThisMonth: monthMessages.length
          },
          unmarkedBatchesToday,
          topDefaulters,
          recentPayments: recentPayments.map((p) => {
            const obj = p.toJSON() as Record<string, unknown>;
            if (obj.studentId && typeof obj.studentId === 'object') {
              obj.student = obj.studentId;
            }
            return obj;
          })
        }
      });
    } catch (err) {
      next(err);
    }
  });

  router.get('/teacher', async (req, res, next) => {
    try {
      const { instituteId, userId, role } = req.auth!;
      const todayDate = toUtcDateOnly(new Date());

      const filter: Record<string, unknown> = { instituteId, isActive: true };
      if (role === 'teacher') filter.teacherId = userId;

      const [batches, activeStudentsList, attendanceToday] = await Promise.all([
        BatchModel.find(filter).sort({ startTime: 1 }),
        StudentModel.find({ instituteId, status: 'active' }, 'batchIds'),
        AttendanceModel.find({ instituteId, date: todayDate }, 'batchId status')
      ]);

      const countMap = new Map<string, number>();
      for (const s of activeStudentsList) {
        for (const bid of s.batchIds) {
          const k = String(bid);
          countMap.set(k, (countMap.get(k) ?? 0) + 1);
        }
      }

      const attByBatch = new Map<string, Array<{ status: string }>>();
      for (const a of attendanceToday) {
        const k = String(a.batchId);
        const list = attByBatch.get(k) ?? [];
        list.push({ status: a.status });
        attByBatch.set(k, list);
      }

      res.json({
        success: true,
        data: {
          date: formatIsoDate(todayDate),
          batches: batches.map((b) => {
            const att = attByBatch.get(b.id) ?? [];
            return {
              id: b.id,
              name: b.name,
              subject: b.subject,
              startTime: b.startTime,
              endTime: b.endTime,
              room: b.room,
              daysOfWeek: b.daysOfWeek,
              studentCount: countMap.get(b.id) ?? 0,
              attendanceMarkedToday: att.length > 0,
              presentCount: att.filter((a) => a.status === 'present' || a.status === 'late').length,
              absentCount: att.filter((a) => a.status === 'absent').length
            };
          })
        }
      });
    } catch (err) {
      next(err);
    }
  });

  router.get(
    '/exports/dues.xlsx',
    requireRole('owner'),
    requirePlanFeature('excelExports'),
    async (req, res, next) => {
      try {
        const instituteId = req.auth!.instituteId;
        await refreshOverdueStatuses(instituteId);
        const today = toUtcDateOnly(new Date());

        const [students, allDues] = await Promise.all([
          StudentModel.find({ instituteId }).populate('batchIds', 'name').sort({ name: 1 }),
          FeeDueModel.find({ instituteId }).sort({ dueDate: 1 })
        ]);

        const duesByStudent = new Map<string, typeof allDues>();
        for (const d of allDues) {
          const sid = String(d.studentId);
          const list = duesByStudent.get(sid) ?? [];
          list.push(d);
          duesByStudent.set(sid, list);
        }

        const rows = students.map((s) => {
          const sDues = duesByStudent.get(s.id) ?? [];
          const totalFees = sDues.reduce((acc, d) => acc + d.amount, 0);
          const paidAmount = sDues.reduce((acc, d) => acc + d.paidAmount, 0);
          const pendingAmount = totalFees - paidAmount;
          const overdueAmount = sDues
            .filter((d) => d.paidAmount < d.amount && d.dueDate < today)
            .reduce((acc, d) => acc + (d.amount - d.paidAmount), 0);
          const nextUnpaid = sDues.find((d) => d.paidAmount < d.amount);
          const sJson = s.toJSON() as Record<string, unknown>;
          const batchNames = Array.isArray(sJson.batchIds)
            ? (sJson.batchIds as Array<{ name: string }>).map((b) => b.name).join(', ')
            : '';

          return {
            studentCode: s.studentCode,
            studentName: s.name,
            parentName: s.parentName || '-',
            parentPhone: s.parentPhone,
            batches: batchNames || '-',
            totalFees,
            paidAmount,
            pendingAmount,
            overdueAmount,
            nextDueDate: nextUnpaid ? formatIsoDate(nextUnpaid.dueDate) : '-',
            status: s.status
          };
        });

        const buf = await generateDuesExcelBuffer(req.institute!.name, rows);
        res.setHeader(
          'Content-Type',
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
        );
        res.setHeader(
          'Content-Disposition',
          `attachment; filename="dues-report-${formatIsoDate(today)}.xlsx"`
        );
        res.send(buf);
      } catch (err) {
        next(err);
      }
    }
  );

  router.get(
    '/exports/collections.xlsx',
    requireRole('owner'),
    requirePlanFeature('excelExports'),
    async (req, res, next) => {
      try {
        const instituteId = req.auth!.instituteId;
        const payments = await PaymentModel.find({ instituteId })
          .populate('studentId', 'studentCode name')
          .populate('collectedBy', 'name')
          .sort({ paidAt: -1 });

        const rows = payments.map((p) => {
          const st = p.studentId as unknown as { studentCode?: string; name?: string } | null;
          const col = p.collectedBy as unknown as { name?: string } | null;
          return {
            receiptNo: p.receiptNo,
            paidAt: p.paidAt.toISOString().slice(0, 10),
            studentCode: st?.studentCode || '-',
            studentName: st?.name || '-',
            method: p.method.toUpperCase(),
            reference: p.reference || '-',
            amount: p.amount,
            collectedBy: col?.name || 'System'
          };
        });

        const buf = await generateCollectionExcelBuffer(req.institute!.name, rows);
        res.setHeader(
          'Content-Type',
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
        );
        res.setHeader(
          'Content-Disposition',
          `attachment; filename="collections-${formatIsoDate(new Date())}.xlsx"`
        );
        res.send(buf);
      } catch (err) {
        next(err);
      }
    }
  );

  router.get(
    '/exports/attendance/:batchId.xlsx',
    requireRole('owner'),
    requirePlanFeature('excelExports'),
    async (req, res, next) => {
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

        const [yearStr, mStr] = monthStr.split('-');
        const year = Number(yearStr);
        const monthIdx = Number(mStr) - 1;
        const start = new Date(Date.UTC(year, monthIdx, 1));
        const lastDay = new Date(Date.UTC(year, monthIdx + 1, 0)).getUTCDate();
        const end = new Date(Date.UTC(year, monthIdx, lastDay));
        const dates: string[] = [];
        for (let d = 1; d <= lastDay; d++) {
          dates.push(formatIsoDate(new Date(Date.UTC(year, monthIdx, d))));
        }

        const [students, records] = await Promise.all([
          StudentModel.find({ instituteId, batchIds: batch._id, status: 'active' }).sort({
            name: 1
          }),
          AttendanceModel.find({
            instituteId,
            batchId: batch._id,
            date: { $gte: start, $lte: end }
          })
        ]);

        const byStudent = new Map<string, Record<string, string>>();
        for (const r of records) {
          const sid = String(r.studentId);
          const m = byStudent.get(sid) ?? {};
          m[formatIsoDate(r.date)] = r.status;
          byStudent.set(sid, m);
        }

        const studentRows = students.map((s) => {
          const statuses = byStudent.get(s.id) ?? {};
          const vals = Object.values(statuses);
          return {
            studentCode: s.studentCode,
            studentName: s.name,
            statuses,
            presentCount: vals.filter((v) => v === 'present' || v === 'late').length,
            totalMarked: vals.length
          };
        });

        const buf = await generateAttendanceExcelBuffer(
          req.institute!.name,
          batch.name,
          monthStr,
          dates,
          studentRows
        );
        res.setHeader(
          'Content-Type',
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
        );
        res.setHeader(
          'Content-Disposition',
          `attachment; filename="attendance-${batch.name.replace(/\s+/g, '-')}-${monthStr}.xlsx"`
        );
        res.send(buf);
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}
