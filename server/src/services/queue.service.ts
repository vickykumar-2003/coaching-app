import { Queue, Worker } from 'bullmq';
import cron from 'node-cron';
import mongoose from 'mongoose';
import { env } from '../config/env.js';
import {
  AttendanceModel,
  BatchModel,
  FeeDueModel,
  InstituteModel,
  JobQueueModel,
  StudentModel
} from '../models/index.js';
import {
  formatIsoDate,
  isDueSoonEligible,
  isOverdueReminderEligible,
  refreshOverdueStatuses,
  toUtcDateOnly
} from './fee.service.js';
import { dispatchWhatsAppMessage, prepareAndLogWhatsAppMessage } from './whatsapp.service.js';

export interface EnqueueOptions {
  delayMs?: number;
  jobKey?: string;
}

export class JobQueueManager {
  private bullQueue: Queue | null = null;
  private bullWorker: Worker | null = null;
  private pollTimer: NodeJS.Timeout | null = null;
  private cronTask: cron.ScheduledTask | null = null;
  private isProcessingLocal = false;
  private stopped = false;
  private activeLocalPromise: Promise<number> | null = null;

  async start(): Promise<void> {
    this.stopped = false;
    if (env.redisUrl) {
      const connection = { url: env.redisUrl };
      this.bullQueue = new Queue('whatsapp-jobs', { connection });
      this.bullWorker = new Worker(
        'whatsapp-jobs',
        async (job) => {
          await this.executeJob(job.name, job.data as Record<string, unknown>);
        },
        { connection, concurrency: 5 }
      );
      this.bullWorker.on('failed', (job, err) => {
        console.error(`[BullMQ] Job ${job?.id} (${job?.name}) failed:`, err.message);
      });
      console.log('[Queue] BullMQ + Redis worker started');
    } else {
      this.pollTimer = setInterval(() => {
        void this.processPendingLocalJobs();
      }, 1500);
      console.log('[Queue] Durable MongoDB job queue worker started (no Redis configured)');
    }

    this.cronTask = cron.schedule(
      '0 10 * * *',
      () => {
        void this.runDailyFeeReminders().catch((err) => {
          console.error('[Cron] Daily fee reminder failed:', err);
        });
      },
      { timezone: 'Asia/Kolkata' }
    );
  }

  async stop(): Promise<void> {
    this.stopped = true;
    if (this.cronTask) {
      this.cronTask.stop();
      this.cronTask = null;
    }
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
    if (this.activeLocalPromise) {
      await this.activeLocalPromise.catch(() => 0);
    }
    if (this.bullWorker) {
      await this.bullWorker.close();
      this.bullWorker = null;
    }
    if (this.bullQueue) {
      await this.bullQueue.close();
      this.bullQueue = null;
    }
  }

  async enqueue(
    name: 'send_whatsapp' | 'absence_alert',
    payload: Record<string, unknown>,
    options: EnqueueOptions = {}
  ): Promise<void> {
    const delayMs = Math.max(0, options.delayMs ?? 0);
    if (this.bullQueue) {
      await this.bullQueue.add(name, payload, {
        jobId: options.jobKey,
        delay: delayMs,
        attempts: 3,
        backoff: { type: 'exponential', delay: 5000 },
        removeOnComplete: 500,
        removeOnFail: 500
      });
      return;
    }

    const runAt = new Date(Date.now() + delayMs);
    if (options.jobKey) {
      await JobQueueModel.findOneAndUpdate(
        { jobKey: options.jobKey },
        {
          $set: {
            queue: 'whatsapp-jobs',
            name,
            payload,
            status: 'pending',
            attempts: 0,
            maxAttempts: 3,
            runAt,
            lastError: null
          }
        },
        { upsert: true }
      );
    } else {
      await JobQueueModel.create({
        queue: 'whatsapp-jobs',
        name,
        payload,
        status: 'pending',
        attempts: 0,
        maxAttempts: 3,
        runAt
      });
    }

    if (delayMs === 0 && !this.stopped) {
      setImmediate(() => {
        if (!this.stopped && mongoose.connection.readyState === 1) {
          void this.processPendingLocalJobs();
        }
      });
    }
  }

  async cancelByJobKey(jobKey: string): Promise<boolean> {
    if (this.bullQueue) {
      const job = await this.bullQueue.getJob(jobKey);
      if (job) {
        await job.remove();
        return true;
      }
      return false;
    }

    const updated = await JobQueueModel.updateMany(
      { jobKey, status: 'pending' },
      { $set: { status: 'cancelled' } }
    );
    return (updated.modifiedCount ?? 0) > 0;
  }

  async processPendingLocalJobs(): Promise<number> {
    if (this.isProcessingLocal || this.stopped || mongoose.connection.readyState !== 1) return 0;
    this.isProcessingLocal = true;
    const run = (async () => {
      let processed = 0;
      try {
        const dueJobs = await JobQueueModel.find({
          status: 'pending',
          runAt: { $lte: new Date() }
        })
          .sort({ runAt: 1 })
          .limit(25);

        for (const job of dueJobs) {
          if (this.stopped || mongoose.connection.readyState !== 1) break;
          const claimed = await JobQueueModel.findOneAndUpdate(
            { _id: job._id, status: 'pending' },
            { $set: { status: 'processing' }, $inc: { attempts: 1 } },
            { new: true }
          );
          if (!claimed) continue;

          try {
            await this.executeJob(claimed.name, claimed.payload);
            if (!this.stopped && mongoose.connection.readyState === 1) {
              await JobQueueModel.updateOne(
                { _id: claimed._id },
                { $set: { status: 'completed', lastError: null } }
              );
            }
            processed++;
          } catch (err) {
            if (this.stopped || mongoose.connection.readyState !== 1) break;
            const message = err instanceof Error ? err.message : 'Job failed';
            if (claimed.attempts >= claimed.maxAttempts) {
              await JobQueueModel.updateOne(
                { _id: claimed._id },
                { $set: { status: 'failed', lastError: message } }
              );
            } else {
              const backoffMs = 5000 * Math.pow(3, claimed.attempts - 1);
              await JobQueueModel.updateOne(
                { _id: claimed._id },
                {
                  $set: {
                    status: 'pending',
                    runAt: new Date(Date.now() + backoffMs),
                    lastError: message
                  }
                }
              );
            }
          }
        }
      } finally {
        this.isProcessingLocal = false;
        this.activeLocalPromise = null;
      }
      return processed;
    })();
    this.activeLocalPromise = run;
    return run;
  }

  private async executeJob(name: string, payload: Record<string, unknown>): Promise<void> {
    if (name === 'send_whatsapp') {
      const messageId = String(payload.messageId || '');
      if (messageId) {
        await dispatchWhatsAppMessage(messageId);
      }
      return;
    }

    if (name === 'absence_alert') {
      const instituteId = String(payload.instituteId || '');
      const studentId = String(payload.studentId || '');
      const batchId = String(payload.batchId || '');
      const dateStr = String(payload.date || '');
      const jobKey = String(payload.jobKey || '');

      if (!instituteId || !studentId || !batchId || !dateStr) return;

      const attendance = await AttendanceModel.findOne({
        studentId,
        batchId,
        date: toUtcDateOnly(dateStr)
      });

      if (!attendance || attendance.status !== 'absent') {
        return;
      }

      const [student, batch] = await Promise.all([
        StudentModel.findById(studentId),
        BatchModel.findById(batchId)
      ]);
      if (!student || !batch) return;

      const prepared = await prepareAndLogWhatsAppMessage({
        instituteId,
        studentId,
        template: 'absent_alert',
        jobKey,
        variables: {
          student_name: student.name,
          batch_name: batch.name
        }
      });

      if (prepared.queued && prepared.message) {
        await dispatchWhatsAppMessage(prepared.message.id);
      }
    }
  }

  async runDailyFeeReminders(instituteIdFilter?: string): Promise<{
    dueSoonQueued: number;
    overdueQueued: number;
    skipped: number;
  }> {
    await refreshOverdueStatuses(instituteIdFilter);
    const today = toUtcDateOnly(new Date());

    const institutes = await InstituteModel.find(
      instituteIdFilter ? { _id: instituteIdFilter } : {}
    );

    let dueSoonQueued = 0;
    let overdueQueued = 0;
    let skipped = 0;

    for (const institute of institutes) {
      const activeStudents = await StudentModel.find({
        instituteId: institute._id,
        status: 'active'
      });
      const studentMap = new Map(activeStudents.map((s) => [s.id, s]));

      const unpaidDues = await FeeDueModel.find({
        instituteId: institute._id,
        status: { $in: ['pending', 'partial', 'overdue'] },
        studentId: { $in: activeStudents.map((s) => s._id) }
      }).sort({ dueDate: 1 });

      const byStudent = new Map<string, typeof unpaidDues>();
      for (const due of unpaidDues) {
        const sid = String(due.studentId);
        const list = byStudent.get(sid) ?? [];
        list.push(due);
        byStudent.set(sid, list);
      }

      for (const [studentId, studentDues] of byStudent.entries()) {
        const student = studentMap.get(studentId);
        if (!student) continue;

        const overdueDues = studentDues.filter((d) =>
          isOverdueReminderEligible(d, institute.overdueGraceDays, today)
        );
        const dueSoonDues = studentDues.filter((d) => isDueSoonEligible(d, today));

        if (overdueDues.length > 0) {
          const totalOverdue = overdueDues.reduce((s, d) => s + (d.amount - d.paidAmount), 0);
          const oldestDueDate = formatIsoDate(overdueDues[0].dueDate);
          const prepared = await prepareAndLogWhatsAppMessage({
            instituteId: institute.id,
            studentId,
            template: 'fee_overdue',
            variables: {
              student_name: student.name,
              amount: totalOverdue,
              due_date: oldestDueDate
            }
          });
          if (prepared.queued && prepared.message) {
            await FeeDueModel.updateMany(
              { _id: { $in: overdueDues.map((d) => d._id) } },
              { $set: { lastReminderAt: new Date() } }
            );
            await this.enqueue('send_whatsapp', { messageId: prepared.message.id });
            overdueQueued++;
          } else {
            skipped++;
          }
          continue;
        }

        if (dueSoonDues.length > 0) {
          const totalDueSoon = dueSoonDues.reduce((s, d) => s + (d.amount - d.paidAmount), 0);
          const dueDate = formatIsoDate(dueSoonDues[0].dueDate);
          const upiLink = institute.upiId
            ? `upi://pay?pa=${encodeURIComponent(institute.upiId)}&pn=${encodeURIComponent(institute.name)}&am=${totalDueSoon}&cu=INR`
            : 'Pay at office or via UPI';
          const prepared = await prepareAndLogWhatsAppMessage({
            instituteId: institute.id,
            studentId,
            template: 'fee_due_soon',
            variables: {
              parent_name: student.parentName || 'Parent',
              student_name: student.name,
              amount: totalDueSoon,
              due_date: dueDate,
              link: upiLink
            }
          });
          if (prepared.queued && prepared.message) {
            await FeeDueModel.updateMany(
              { _id: { $in: dueSoonDues.map((d) => d._id) } },
              { $set: { lastReminderAt: new Date() } }
            );
            await this.enqueue('send_whatsapp', { messageId: prepared.message.id });
            dueSoonQueued++;
          } else {
            skipped++;
          }
        }
      }
    }

    return { dueSoonQueued, overdueQueued, skipped };
  }
}
