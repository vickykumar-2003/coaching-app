import type { DueStatus, FeeFrequency, PaymentMethod } from '../shared/constants.js';
import { AppError } from '../middleware/errorHandler.js';
import {
  FeeDueModel,
  FeePlanModel,
  InstituteModel,
  PaymentModel,
  StudentModel,
  isValidObjectId
} from '../models/index.js';
import { recordAuditLog } from './audit.service.js';

export interface GeneratedInstallment {
  installmentNo: number;
  dueDate: Date;
  amount: number;
}

export function toUtcDateOnly(dateInput: Date | string): Date {
  if (typeof dateInput === 'string') {
    const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(dateInput);
    if (match) {
      return new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
    }
  }
  const d = new Date(dateInput);
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}

export function formatIsoDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function addMonthsUtc(date: Date, months: number): Date {
  const year = date.getUTCFullYear();
  const month = date.getUTCMonth() + months;
  const day = date.getUTCDate();
  const targetFirst = new Date(Date.UTC(year, month, 1));
  const lastDayOfTargetMonth = new Date(
    Date.UTC(targetFirst.getUTCFullYear(), targetFirst.getUTCMonth() + 1, 0)
  ).getUTCDate();
  return new Date(
    Date.UTC(
      targetFirst.getUTCFullYear(),
      targetFirst.getUTCMonth(),
      Math.min(day, lastDayOfTargetMonth)
    )
  );
}

export function daysBetweenUtc(from: Date, to: Date): number {
  const a = toUtcDateOnly(from).getTime();
  const b = toUtcDateOnly(to).getTime();
  return Math.round((b - a) / (24 * 60 * 60 * 1000));
}

export function generateInstallmentSchedule(
  totalAmount: number,
  installments: number,
  frequency: FeeFrequency,
  startDateInput: Date | string
): GeneratedInstallment[] {
  if (!Number.isInteger(totalAmount) || totalAmount <= 0) {
    throw new AppError(400, 'INVALID_AMOUNT', 'Total fee amount must be a positive integer');
  }
  const count = frequency === 'one_time' ? 1 : installments;
  if (!Number.isInteger(count) || count < 1 || count > 60) {
    throw new AppError(400, 'INVALID_INSTALLMENTS', 'Installments must be between 1 and 60');
  }

  const startDate = toUtcDateOnly(startDateInput);
  const baseAmount = Math.floor(totalAmount / count);
  const remainder = totalAmount % count;
  const monthStep = frequency === 'quarterly' ? 3 : 1;

  const schedule: GeneratedInstallment[] = [];
  for (let i = 0; i < count; i++) {
    const amount = i < remainder ? baseAmount + 1 : baseAmount;
    const dueDate = frequency === 'one_time' ? startDate : addMonthsUtc(startDate, i * monthStep);
    schedule.push({
      installmentNo: i + 1,
      dueDate,
      amount
    });
  }
  return schedule;
}

export function computeDueStatus(
  amount: number,
  paidAmount: number,
  dueDate: Date,
  today: Date = toUtcDateOnly(new Date())
): DueStatus {
  if (paidAmount >= amount) return 'paid';
  if (paidAmount > 0) return 'partial';
  if (toUtcDateOnly(dueDate).getTime() < toUtcDateOnly(today).getTime()) return 'overdue';
  return 'pending';
}

export function isDueSoonEligible(
  due: { amount: number; paidAmount: number; dueDate: Date; lastReminderAt: Date | null },
  today: Date = toUtcDateOnly(new Date())
): boolean {
  if (due.paidAmount >= due.amount) return false;
  const daysUntilDue = daysBetweenUtc(today, due.dueDate);
  if (daysUntilDue < 0 || daysUntilDue > 3) return false;
  if (due.lastReminderAt) {
    const daysSinceReminder = daysBetweenUtc(due.lastReminderAt, today);
    if (daysSinceReminder < 3) return false;
  }
  return true;
}

export function isOverdueReminderEligible(
  due: { amount: number; paidAmount: number; dueDate: Date; lastReminderAt: Date | null },
  graceDays = 7,
  today: Date = toUtcDateOnly(new Date())
): boolean {
  if (due.paidAmount >= due.amount) return false;
  const daysOverdue = daysBetweenUtc(due.dueDate, today);
  if (daysOverdue < graceDays) return false;
  if (due.lastReminderAt) {
    const daysSinceReminder = daysBetweenUtc(due.lastReminderAt, today);
    if (daysSinceReminder < 7) return false;
  }
  return true;
}

export async function createFeePlanForStudent(params: {
  instituteId: string;
  studentId: string;
  userId?: string;
  title?: string;
  totalAmount: number;
  installments: number;
  frequency: FeeFrequency;
  startDate: Date | string;
  forceReplace?: boolean;
}) {
  if (!isValidObjectId(params.studentId)) {
    throw new AppError(404, 'STUDENT_NOT_FOUND', 'Student not found');
  }
  const student = await StudentModel.findOne({
    _id: params.studentId,
    instituteId: params.instituteId
  });
  if (!student) {
    throw new AppError(404, 'STUDENT_NOT_FOUND', 'Student not found');
  }

  const existingPaidDues = await FeeDueModel.countDocuments({
    instituteId: params.instituteId,
    studentId: params.studentId,
    paidAmount: { $gt: 0 }
  });

  if (existingPaidDues > 0 && !params.forceReplace) {
    throw new AppError(
      409,
      'PLAN_HAS_PAYMENTS',
      'This student already has recorded payments against an existing fee plan. Confirm to add or regenerate a new plan without deleting payment history.'
    );
  }

  const schedule = generateInstallmentSchedule(
    params.totalAmount,
    params.installments,
    params.frequency,
    params.startDate
  );
  const today = toUtcDateOnly(new Date());

  if (existingPaidDues === 0) {
    const oldPlans = await FeePlanModel.find({
      instituteId: params.instituteId,
      studentId: params.studentId,
      isActive: true
    });
    if (oldPlans.length > 0) {
      const oldIds = oldPlans.map((p) => p._id);
      await FeeDueModel.deleteMany({ feePlanId: { $in: oldIds }, paidAmount: 0 });
      await FeePlanModel.updateMany({ _id: { $in: oldIds } }, { $set: { isActive: false } });
    }
  }

  const plan = await FeePlanModel.create({
    instituteId: params.instituteId,
    studentId: params.studentId,
    title: params.title?.trim() || 'Tuition Fee Plan',
    totalAmount: params.totalAmount,
    installments: schedule.length,
    frequency: params.frequency,
    startDate: toUtcDateOnly(params.startDate),
    isActive: true
  });

  const feeDues = await FeeDueModel.insertMany(
    schedule.map((item) => ({
      instituteId: params.instituteId,
      feePlanId: plan._id,
      studentId: params.studentId,
      installmentNo: item.installmentNo,
      dueDate: item.dueDate,
      amount: item.amount,
      paidAmount: 0,
      status: computeDueStatus(item.amount, 0, item.dueDate, today)
    }))
  );

  await recordAuditLog({
    instituteId: params.instituteId,
    userId: params.userId,
    action: 'FEE_PLAN_CREATED',
    entityType: 'fee_plan',
    entityId: plan.id,
    details: {
      studentId: params.studentId,
      totalAmount: params.totalAmount,
      installments: schedule.length,
      frequency: params.frequency
    }
  });

  return {
    ...plan.toJSON(),
    feeDues: feeDues.map((d) => d.toJSON())
  };
}

// Per-student async mutex to serialize concurrent payment allocations safely in MongoDB
const studentPaymentLocks = new Map<string, Promise<unknown>>();

async function withStudentLock<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const previous = studentPaymentLocks.get(key) ?? Promise.resolve();
  let release!: () => void;
  const current = new Promise<void>((resolve) => {
    release = resolve;
  });
  studentPaymentLocks.set(key, previous.then(() => current));

  await previous;
  try {
    return await fn();
  } finally {
    release();
    if (studentPaymentLocks.get(key) === current) {
      studentPaymentLocks.delete(key);
    }
  }
}

export async function recordPaymentTransaction(params: {
  instituteId: string;
  studentId: string;
  amount: number;
  method: PaymentMethod;
  reference?: string | null;
  collectedBy?: string | null;
  specificDueId?: string | null;
  paidAt?: Date;
}) {
  if (!Number.isInteger(params.amount) || params.amount <= 0) {
    throw new AppError(400, 'INVALID_PAYMENT_AMOUNT', 'Payment amount must be a positive integer');
  }
  if (!isValidObjectId(params.studentId)) {
    throw new AppError(404, 'STUDENT_NOT_FOUND', 'Student not found');
  }

  return withStudentLock(`${params.instituteId}:${params.studentId}`, async () => {
    const today = toUtcDateOnly(new Date());

    const student = await StudentModel.findOne({
      _id: params.studentId,
      instituteId: params.instituteId
    });
    if (!student) {
      throw new AppError(404, 'STUDENT_NOT_FOUND', 'Student not found');
    }

    const unpaidDues = await FeeDueModel.find({
      instituteId: params.instituteId,
      studentId: params.studentId,
      $expr: { $lt: ['$paidAmount', '$amount'] }
    }).sort({ dueDate: 1, installmentNo: 1 });

    if (unpaidDues.length === 0) {
      throw new AppError(400, 'NO_UNPAID_DUES', 'This student has no pending dues');
    }

    const totalRemaining = unpaidDues.reduce((sum, d) => sum + (d.amount - d.paidAmount), 0);
    if (params.amount > totalRemaining) {
      throw new AppError(
        400,
        'OVERPAYMENT_NOT_ALLOWED',
        `Payment of Rs ${params.amount} exceeds total remaining dues of Rs ${totalRemaining}`
      );
    }

    let orderedDues = [...unpaidDues];
    if (params.specificDueId) {
      const idx = orderedDues.findIndex((d) => d.id === params.specificDueId);
      if (idx === -1) {
        throw new AppError(
          404,
          'FEE_DUE_NOT_FOUND',
          'Target fee due not found or already fully paid'
        );
      }
      const [target] = orderedDues.splice(idx, 1);
      orderedDues = [target, ...orderedDues];
    }

    // Atomic sequence increment on Institute document
    const updatedInst = await InstituteModel.findOneAndUpdate(
      { _id: params.instituteId },
      { $inc: { nextReceiptSeq: 1 } },
      { new: false }
    );
    if (!updatedInst) {
      throw new AppError(404, 'INSTITUTE_NOT_FOUND', 'Institute not found');
    }
    const receiptNo = `RCPT-${String(updatedInst.nextReceiptSeq).padStart(6, '0')}`;

    let remainingToAllocate = params.amount;
    const allocations: Array<{
      feeDueId: string;
      allocated: number;
      newPaid: number;
      newStatus: DueStatus;
    }> = [];

    for (const due of orderedDues) {
      if (remainingToAllocate <= 0) break;
      const dueRemaining = due.amount - due.paidAmount;
      if (dueRemaining <= 0) continue;
      const allocateNow = Math.min(remainingToAllocate, dueRemaining);
      const newPaid = due.paidAmount + allocateNow;
      const newStatus = computeDueStatus(due.amount, newPaid, due.dueDate, today);

      // Optimistic CAS update ensures paidAmount wasn't modified concurrently
      const casUpdated = await FeeDueModel.findOneAndUpdate(
        { _id: due._id, paidAmount: due.paidAmount },
        { $set: { paidAmount: newPaid, status: newStatus } },
        { new: true }
      );
      if (!casUpdated) {
        throw new AppError(409, 'CONCURRENT_UPDATE', 'Fee due modified concurrently; please retry');
      }

      allocations.push({
        feeDueId: due.id,
        allocated: allocateNow,
        newPaid,
        newStatus
      });
      remainingToAllocate -= allocateNow;
    }

    const payment = await PaymentModel.create({
      instituteId: params.instituteId,
      studentId: params.studentId,
      feeDueId: allocations[0]?.feeDueId ?? null,
      amount: params.amount,
      method: params.method,
      reference: params.reference?.trim() || null,
      receiptNo,
      collectedBy: params.collectedBy ?? null,
      paidAt: params.paidAt ?? new Date(),
      allocations: allocations.map((a) => ({
        feeDueId: a.feeDueId,
        amount: a.allocated
      }))
    });

    await recordAuditLog({
      instituteId: params.instituteId,
      userId: params.collectedBy ?? null,
      action: 'PAYMENT_RECORDED',
      entityType: 'payment',
      entityId: payment.id,
      details: {
        studentId: params.studentId,
        amount: params.amount,
        method: params.method,
        receiptNo,
        allocations: allocations.map((a) => ({ feeDueId: a.feeDueId, amount: a.allocated }))
      }
    });

    return {
      payment: payment.toJSON(),
      allocations,
      student: student.toJSON()
    };
  });
}

export async function refreshOverdueStatuses(instituteId?: string): Promise<number> {
  const today = toUtcDateOnly(new Date());
  const result = await FeeDueModel.updateMany(
    {
      ...(instituteId ? { instituteId } : {}),
      status: 'pending',
      paidAmount: 0,
      dueDate: { $lt: today }
    },
    { $set: { status: 'overdue' } }
  );
  return result.modifiedCount ?? 0;
}

export async function getStudentLedgerSummary(instituteId: string, studentId: string) {
  await refreshOverdueStatuses(instituteId);
  const [plans, dues, payments] = await Promise.all([
    FeePlanModel.find({ instituteId, studentId }).sort({ createdAt: -1 }),
    FeeDueModel.find({ instituteId, studentId }).sort({ dueDate: 1, installmentNo: 1 }),
    PaymentModel.find({ instituteId, studentId })
      .populate('collectedBy', 'name role')
      .sort({ paidAt: -1 })
  ]);

  const totalFees = dues.reduce((s, d) => s + d.amount, 0);
  const totalPaid = dues.reduce((s, d) => s + d.paidAmount, 0);
  const totalPending = totalFees - totalPaid;
  const today = toUtcDateOnly(new Date());
  const totalOverdue = dues
    .filter((d) => d.status === 'overdue' || (d.status === 'partial' && d.dueDate < today))
    .reduce((s, d) => s + (d.amount - d.paidAmount), 0);

  return {
    plans: plans.map((p) => p.toJSON()),
    dues: dues.map((d) => d.toJSON()),
    payments: payments.map((p) => {
      const obj = p.toJSON() as Record<string, unknown>;
      if (obj.collectedBy && typeof obj.collectedBy === 'object') {
        obj.collector = obj.collectedBy;
      }
      return obj;
    }),
    summary: {
      totalFees,
      totalPaid,
      totalPending,
      totalOverdue
    }
  };
}
