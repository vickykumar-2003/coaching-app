import crypto from 'node:crypto';
import { Router } from 'express';
import { env } from '../config/env.js';
import { AppError } from '../middleware/errorHandler.js';
import { MessageModel, PaymentModel } from '../models/index.js';
import { recordPaymentTransaction } from '../services/fee.service.js';
import { prepareAndLogWhatsAppMessage, verifyWebhookSignature } from '../services/whatsapp.service.js';
import type { JobQueueManager } from '../services/queue.service.js';

export function createWebhookRouter(queue: JobQueueManager): Router {
  const router = Router();

  router.get('/whatsapp', (req, res) => {
    const mode = req.query['hub.mode'];
    const token = req.query['hub.verify_token'];
    const challenge = req.query['hub.challenge'];

    if (mode === 'subscribe' && token === env.whatsappWebhookSecret) {
      res.status(200).send(String(challenge ?? ''));
      return;
    }
    res.status(403).send('Verification failed');
  });

  router.post('/whatsapp', async (req, res, next) => {
    try {
      const rawBody = JSON.stringify(req.body ?? {});
      const signature = req.header('x-hub-signature-256');
      if (!verifyWebhookSignature(rawBody, signature, env.whatsappWebhookSecret)) {
        throw new AppError(401, 'INVALID_SIGNATURE', 'Invalid WhatsApp webhook signature');
      }

      const statuses = (req.body?.entry ?? [])
        .flatMap((e: { changes?: Array<{ value?: { statuses?: unknown[] } }> }) => e.changes ?? [])
        .flatMap(
          (c: {
            value?: {
              statuses?: Array<{ id?: string; status?: string; errors?: Array<{ title?: string }> }>;
            };
          }) => c.value?.statuses ?? []
        );

      let updatedCount = 0;
      for (const st of statuses) {
        if (!st.id || !st.status) continue;
        const msg = await MessageModel.findOne({ providerMsgId: st.id });
        if (!msg) continue;

        const now = new Date();
        if (st.status === 'delivered' && msg.status !== 'read') {
          await MessageModel.updateOne(
            { _id: msg._id },
            { $set: { status: 'delivered', deliveredAt: msg.deliveredAt ?? now } }
          );
          updatedCount++;
        } else if (st.status === 'read') {
          await MessageModel.updateOne(
            { _id: msg._id },
            {
              $set: {
                status: 'read',
                deliveredAt: msg.deliveredAt ?? now,
                readAt: msg.readAt ?? now
              }
            }
          );
          updatedCount++;
        } else if (st.status === 'failed') {
          await MessageModel.updateOne(
            { _id: msg._id },
            {
              $set: {
                status: 'failed',
                failureReason: st.errors?.[0]?.title || 'Delivery failed at provider'
              }
            }
          );
          updatedCount++;
        }
      }

      res.json({ success: true, data: { updatedCount } });
    } catch (err) {
      next(err);
    }
  });

  router.post('/razorpay', async (req, res, next) => {
    try {
      const rawBody = JSON.stringify(req.body ?? {});
      const signature = req.header('x-razorpay-signature');
      const expected = crypto
        .createHmac('sha256', env.razorpayWebhookSecret)
        .update(rawBody)
        .digest('hex');

      if (
        !signature ||
        signature.length !== expected.length ||
        !crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expected))
      ) {
        throw new AppError(401, 'INVALID_SIGNATURE', 'Invalid Razorpay webhook signature');
      }

      const payload = req.body?.payload?.payment?.entity;
      const razorpayPaymentId = String(payload?.id || '');
      const notes = payload?.notes as { instituteId?: string; studentId?: string } | undefined;
      const amountInr = Math.round(Number(payload?.amount || 0) / 100);

      if (!razorpayPaymentId || !notes?.instituteId || !notes?.studentId || amountInr <= 0) {
        res.json({ success: true, data: { ignored: true } });
        return;
      }

      const existing = await PaymentModel.findOne({
        instituteId: notes.instituteId,
        reference: razorpayPaymentId
      });
      if (existing) {
        res.json({ success: true, data: { idempotent: true, paymentId: existing.id } });
        return;
      }

      const result = await recordPaymentTransaction({
        instituteId: notes.instituteId,
        studentId: notes.studentId,
        amount: amountInr,
        method: 'upi',
        reference: razorpayPaymentId
      });

      const prepared = await prepareAndLogWhatsAppMessage({
        instituteId: notes.instituteId,
        studentId: notes.studentId,
        template: 'fee_receipt',
        variables: {
          amount: amountInr,
          student_name: result.student.name,
          receipt_no: result.payment.receiptNo
        }
      });
      if (prepared.queued && prepared.message) {
        await queue.enqueue('send_whatsapp', { messageId: prepared.message.id });
      }

      res.json({
        success: true,
        data: { paymentId: result.payment.id, receiptNo: result.payment.receiptNo }
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
