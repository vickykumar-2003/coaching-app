import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { connectMongoDatabase, type MongoConnectionHandle } from '../db/mongo.js';
import { FeeDueModel } from '../models/index.js';
import { JobQueueManager } from '../services/queue.service.js';
import { createApp } from '../app.js';
import { createRateLimiter } from '../middleware/rateLimit.js';
import express from 'express';

describe('Pre-Deploy QA Verification Suite', () => {
  let mongo: MongoConnectionHandle;
  let queue: JobQueueManager;
  let app: ReturnType<typeof createApp>;

  let ownerToken = '';
  let batchId = '';
  let studentId = '';
  let paymentId = '';

  beforeAll(async () => {
    mongo = await connectMongoDatabase({ inMemory: true });
    queue = new JobQueueManager();
    app = createApp(queue);

    const signup = await request(app).post('/api/v1/auth/signup').send({
      instituteName: 'QA Test Academy',
      ownerName: 'QA Owner',
      phone: '9888800001',
      city: 'Delhi',
      plan: 'standard'
    });
    ownerToken = signup.body.data.accessToken;

    const batchRes = await request(app)
      .post('/api/v1/batches')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ name: 'QA Physics', subject: 'Physics', startTime: '09:00', endTime: '10:30' });
    batchId = batchRes.body.data.id;

    // Due date 10 days ago so overdue reminder triggers
    const tenDaysAgo = new Date(Date.now() - 10 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const studentRes = await request(app)
      .post('/api/v1/students')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        name: 'QA Student One',
        parentName: 'QA Parent',
        parentPhone: '9888811111',
        whatsappOptIn: true,
        classGrade: 'Class 12',
        batchIds: [batchId],
        feePlan: {
          totalAmount: 6000,
          installments: 2,
          frequency: 'monthly',
          startDate: tenDaysAgo
        }
      });
    studentId = studentRes.body.data.id;
  });

  afterAll(async () => {
    await queue.stop();
    await mongo.stop();
  });

  it('GET /health reports mongodb connected 200 OK', async () => {
    const res = await request(app).get('/health');
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.database).toBe('mongodb');
    expect(res.body.data.dbConnected).toBe(true);
  });

  it('Returns valid waMeUrl on manual reminder, receipt, and send-receipt', async () => {
    const remindRes = await request(app)
      .post('/api/v1/whatsapp/send-reminder')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ studentId });
    expect(remindRes.status).toBe(201);
    expect(remindRes.body.data.waMeUrl).toContain('https://wa.me/919888811111?text=');

    const payRes = await request(app)
      .post('/api/v1/fees/payments')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ studentId, amount: 3000, method: 'upi', sendWhatsAppReceipt: false });
    expect(payRes.status).toBe(201);
    paymentId = payRes.body.data.payment.id;

    const receiptRes = await request(app)
      .get(`/api/v1/fees/payments/${paymentId}/receipt`)
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(receiptRes.status).toBe(200);
    expect(receiptRes.body.data.waMeUrl).toContain('https://wa.me/919888811111?text=');

    const sendReceiptRes = await request(app)
      .post(`/api/v1/fees/payments/${paymentId}/send-receipt`)
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(sendReceiptRes.status).toBe(200);
    expect(sendReceiptRes.body.data.waMeUrl).toContain('https://wa.me/919888811111?text=');
  });

  it('Warns (409) when regenerating fee plan after payments exist unless forceReplace=true', async () => {
    const conflict = await request(app)
      .post('/api/v1/fees/plans')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        studentId,
        totalAmount: 5000,
        installments: 2,
        frequency: 'monthly',
        startDate: '2026-06-01',
        forceReplace: false
      });
    expect(conflict.status).toBe(409);
    expect(conflict.body.error.code).toBe('PLAN_HAS_PAYMENTS');

    const confirmed = await request(app)
      .post('/api/v1/fees/plans')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        studentId,
        totalAmount: 5000,
        installments: 2,
        frequency: 'monthly',
        startDate: '2026-06-01',
        forceReplace: true
      });
    expect(confirmed.status).toBe(201);
  });

  it('Daily reminder sweep triggers once for due-soon/overdue and respects weekly cadence', async () => {
    // Set one unpaid due to 2 days from now (due soon) and clear lastReminderAt
    const twoDaysLater = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000);
    await FeeDueModel.updateMany({ studentId }, { $set: { lastReminderAt: null, dueDate: twoDaysLater } });

    const sweep1 = await request(app)
      .post('/api/v1/whatsapp/run-daily-reminders')
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(sweep1.status).toBe(200);
    expect(sweep1.body.data.dueSoonQueued).toBe(1);

    // Immediate second sweep must NOT re-send (prevents spam)
    const sweep2 = await request(app)
      .post('/api/v1/whatsapp/run-daily-reminders')
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(sweep2.status).toBe(200);
    expect(sweep2.body.data.dueSoonQueued).toBe(0);
  });

  it('Excel exports (.xlsx) work on Standard plan and are gated (403) on Basic plan', async () => {
    const duesRes = await request(app)
      .get('/api/v1/dashboard/exports/dues.xlsx')
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(duesRes.status).toBe(200);
    expect(duesRes.headers['content-type']).toContain('spreadsheetml.sheet');

    const colRes = await request(app)
      .get('/api/v1/dashboard/exports/collections.xlsx')
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(colRes.status).toBe(200);

    const attRes = await request(app)
      .get(`/api/v1/dashboard/exports/attendance/${batchId}.xlsx`)
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(attRes.status).toBe(200);

    // Downgrade to Basic plan -> Excel exports must be blocked (403)
    await request(app)
      .post('/api/v1/institute/plan')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ plan: 'basic' });

    const blockedDues = await request(app)
      .get('/api/v1/dashboard/exports/dues.xlsx')
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(blockedDues.status).toBe(403);
    expect(blockedDues.body.error.code).toBe('PLAN_UPGRADE_REQUIRED');
  });

  it('Deactivating a student preserves ledger and payment history', async () => {
    const deact = await request(app)
      .post(`/api/v1/students/${studentId}/deactivate`)
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(deact.status).toBe(200);
    expect(deact.body.data.status).toBe('inactive');

    const ledger = await request(app)
      .get(`/api/v1/fees/students/${studentId}`)
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(ledger.status).toBe(200);
    expect(ledger.body.data.summary.totalPaid).toBe(3000);
  });

  it('Rate limiter blocks excessive requests with 429', async () => {
    const testApp = express();
    testApp.post('/limited', createRateLimiter({ windowMs: 60_000, max: 2 }), (_req, res) => {
      res.json({ ok: true });
    });

    expect((await request(testApp).post('/limited')).status).toBe(200);
    expect((await request(testApp).post('/limited')).status).toBe(200);
    expect((await request(testApp).post('/limited')).status).toBe(429);
  });
});
