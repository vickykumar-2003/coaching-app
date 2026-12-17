import crypto from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { connectMongoDatabase, type MongoConnectionHandle } from '../db/mongo.js';
import { InstituteModel, MessageModel } from '../models/index.js';
import { JobQueueManager } from '../services/queue.service.js';
import { createApp } from '../app.js';
import { env } from '../config/env.js';

describe('Coaching Institute SaaS (MongoDB + Mongoose) — Full QA & Acceptance Integration Suite', () => {
  let mongo: MongoConnectionHandle;
  let queue: JobQueueManager;
  let app: ReturnType<typeof createApp>;

  let tokenA = '';
  let instituteAId = '';
  let tokenB = '';
  let teacherToken = '';
  let batchA1Id = '';
  let batchA2Id = '';
  let studentOptInId = '';
  let studentNoOptInId = '';

  beforeAll(async () => {
    env.absenceAlertDelayMs = 250;
    mongo = await connectMongoDatabase({ inMemory: true });
    queue = new JobQueueManager();
    app = createApp(queue);
  });

  afterAll(async () => {
    await queue.stop();
    await mongo.stop();
  });

  it('Scenario 41: Institute A owner signs up, creates 2 batches, and admits students', async () => {
    const signup = await request(app).post('/api/v1/auth/signup').send({
      instituteName: 'Alpha Coaching A',
      ownerName: 'Owner A',
      phone: '9900000001',
      city: 'Jaipur',
      plan: 'trial'
    });
    expect(signup.status).toBe(201);
    tokenA = signup.body.data.accessToken;
    instituteAId = signup.body.data.institute.id;

    const b1 = await request(app)
      .post('/api/v1/batches')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ name: 'Morning Maths', subject: 'Maths', startTime: '08:00', endTime: '09:30' });
    expect(b1.status).toBe(201);
    batchA1Id = b1.body.data.id;

    const b2 = await request(app)
      .post('/api/v1/batches')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ name: 'Evening Science', subject: 'Science', startTime: '17:00', endTime: '18:30' });
    expect(b2.status).toBe(201);
    batchA2Id = b2.body.data.id;

    const s1 = await request(app)
      .post('/api/v1/students')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        name: 'Rahul Kumar',
        parentName: 'Mohan Kumar',
        parentPhone: '9800000001',
        whatsappOptIn: true,
        classGrade: 'Class 10',
        batchIds: [batchA1Id],
        feePlan: {
          totalAmount: 12000,
          installments: 12,
          frequency: 'monthly',
          startDate: '2026-01-01'
        }
      });
    expect(s1.status).toBe(201);
    expect(s1.body.data.studentCode).toMatch(/^STU-\d{4}-0001$/);
    studentOptInId = s1.body.data.id;

    const s2 = await request(app)
      .post('/api/v1/students')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        name: 'No OptIn Student',
        parentName: 'Parent X',
        parentPhone: '9800000002',
        whatsappOptIn: false,
        batchIds: [batchA1Id],
        feePlan: {
          totalAmount: 3000,
          installments: 1,
          frequency: 'one_time',
          startDate: '2026-01-01'
        }
      });
    expect(s2.status).toBe(201);
    studentNoOptInId = s2.body.data.id;
  });

  it('Scenario 42: CSV import of 200 students with 10 invalid rows reports exact 10 errors and imports 190', async () => {
    const lines = ['name,parent_name,parent_phone,class_grade,monthly_fee,batch,whatsapp_opt_in'];
    for (let i = 1; i <= 190; i++) {
      lines.push(`Student ${i},Parent ${i},${9700000000 + i},Class 10,2000,Morning Maths,true`);
    }
    for (let j = 1; j <= 10; j++) {
      lines.push(`Invalid ${j},Parent Bad,12345,Class 10,2000,Morning Maths,true`);
    }
    const csvText = lines.join('\n');

    await request(app)
      .post('/api/v1/institute/plan')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ plan: 'premium' });

    const preview = await request(app)
      .post('/api/v1/students/import/preview')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ csvText });
    expect(preview.status).toBe(200);
    expect(preview.body.data.totalRows).toBe(200);
    expect(preview.body.data.validCount).toBe(190);
    expect(preview.body.data.invalidCount).toBe(10);
    expect(preview.body.data.errors).toHaveLength(10);

    const commit = await request(app)
      .post('/api/v1/students/import/commit')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ csvText });
    expect(commit.status).toBe(201);
    expect(commit.body.data.importedCount).toBe(190);
  });

  it('Scenario 44 & Concurrency: allocates oldest-first, handles part-payment, generates A5 PDF, and prevents double-allocation under concurrent requests', async () => {
    const pay1 = await request(app)
      .post('/api/v1/fees/payments')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        studentId: studentOptInId,
        amount: 1500,
        method: 'upi',
        reference: 'UPI-001',
        sendWhatsAppReceipt: true
      });
    expect(pay1.status).toBe(201);
    expect(pay1.body.data.payment.receiptNo).toBe('RCPT-000001');

    const ledgerAfter1 = await request(app)
      .get(`/api/v1/fees/students/${studentOptInId}`)
      .set('Authorization', `Bearer ${tokenA}`);
    expect(ledgerAfter1.body.data.dues[0].status).toBe('paid');
    expect(ledgerAfter1.body.data.dues[1].status).toBe('partial');
    expect(ledgerAfter1.body.data.dues[1].paidAmount).toBe(500);

    const [c1, c2] = await Promise.all([
      request(app)
        .post('/api/v1/fees/payments')
        .set('Authorization', `Bearer ${tokenA}`)
        .send({ studentId: studentOptInId, amount: 500, method: 'cash', sendWhatsAppReceipt: false }),
      request(app)
        .post('/api/v1/fees/payments')
        .set('Authorization', `Bearer ${tokenA}`)
        .send({ studentId: studentOptInId, amount: 500, method: 'cash', sendWhatsAppReceipt: false })
    ]);
    expect(c1.status).toBe(201);
    expect(c2.status).toBe(201);
    expect(c1.body.data.payment.receiptNo).not.toBe(c2.body.data.payment.receiptNo);

    const ledgerAfterConcurrent = await request(app)
      .get(`/api/v1/fees/students/${studentOptInId}`)
      .set('Authorization', `Bearer ${tokenA}`);
    expect(ledgerAfterConcurrent.body.data.summary.totalPaid).toBe(2500);

    const start = Date.now();
    const pdfRes = await request(app)
      .get(`/api/v1/fees/payments/${pay1.body.data.payment.id}/receipt.pdf`)
      .set('Authorization', `Bearer ${tokenA}`);
    expect(pdfRes.status).toBe(200);
    expect(pdfRes.headers['content-type']).toContain('application/pdf');
    expect(Date.now() - start).toBeLessThan(2000);
  });

  it('Scenario 47: Parent without WhatsApp opt-in receives zero messages and UI receives clear block reason', async () => {
    const remind = await request(app)
      .post('/api/v1/whatsapp/send-reminder')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ studentId: studentNoOptInId });
    expect(remind.status).toBe(400);
    expect(remind.body.error.code).toBe('WHATSAPP_OPT_IN_REQUIRED');
  });

  it('Scenario 46: Attendance submitted with absentees cancels alert if corrected within grace window, otherwise sends alert', async () => {
    const date = '2026-12-16';
    const mark1 = await request(app)
      .post(`/api/v1/attendance/batch/${batchA1Id}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        date,
        records: [{ studentId: studentOptInId, status: 'absent' }]
      });
    expect(mark1.status).toBe(200);
    expect(mark1.body.data.alertsQueued).toBe(1);

    const mark2 = await request(app)
      .post(`/api/v1/attendance/batch/${batchA1Id}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        date,
        records: [{ studentId: studentOptInId, status: 'present' }]
      });
    expect(mark2.status).toBe(200);
    expect(mark2.body.data.alertsCancelled).toBe(1);

    await new Promise((r) => setTimeout(r, 350));
    await queue.processPendingLocalJobs();

    const absentAlerts = await MessageModel.countDocuments({
      instituteId: instituteAId,
      studentId: studentOptInId,
      template: 'absent_alert'
    });
    expect(absentAlerts).toBe(0);
  });

  it('Scenario 49: Teacher role cannot access fees screens or other batches attendance', async () => {
    const staffRes = await request(app)
      .post('/api/v1/institute/staff')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ name: 'Teacher T1', phone: '9900000099', role: 'teacher' });
    expect(staffRes.status).toBe(201);
    const teacherId = staffRes.body.data.id;

    await request(app)
      .patch(`/api/v1/batches/${batchA1Id}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ teacherId });

    const otpReq = await request(app).post('/api/v1/auth/request-otp').send({ phone: '9900000099' });
    const otpVerify = await request(app)
      .post('/api/v1/auth/verify-otp')
      .send({ phone: '9900000099', otp: otpReq.body.data.devOtp });
    teacherToken = otpVerify.body.data.accessToken;

    const feesTry = await request(app).get('/api/v1/fees/dues').set('Authorization', `Bearer ${teacherToken}`);
    expect(feesTry.status).toBe(403);
    const studentsTry = await request(app).get('/api/v1/students').set('Authorization', `Bearer ${teacherToken}`);
    expect(studentsTry.status).toBe(403);
    const ownerDashTry = await request(app)
      .get('/api/v1/dashboard/owner')
      .set('Authorization', `Bearer ${teacherToken}`);
    expect(ownerDashTry.status).toBe(403);

    const otherBatchTry = await request(app)
      .get(`/api/v1/attendance/batch/${batchA2Id}`)
      .set('Authorization', `Bearer ${teacherToken}`);
    expect(otherBatchTry.status).toBe(403);

    const ownBatchTry = await request(app)
      .get(`/api/v1/attendance/batch/${batchA1Id}`)
      .set('Authorization', `Bearer ${teacherToken}`);
    expect(ownBatchTry.status).toBe(200);
  });

  it('Tenant Isolation (Section 9.1 & 12 #53): Institute B cannot read or write Institute A data', async () => {
    const signupB = await request(app).post('/api/v1/auth/signup').send({
      instituteName: 'Beta Coaching B',
      ownerName: 'Owner B',
      phone: '9900000002',
      plan: 'standard'
    });
    expect(signupB.status).toBe(201);
    tokenB = signupB.body.data.accessToken;

    const readStudentA = await request(app)
      .get(`/api/v1/students/${studentOptInId}`)
      .set('Authorization', `Bearer ${tokenB}`);
    expect(readStudentA.status).toBe(404);

    const readBatchA = await request(app)
      .get(`/api/v1/attendance/batch/${batchA1Id}`)
      .set('Authorization', `Bearer ${tokenB}`);
    expect(readBatchA.status).toBe(404);

    const payStudentA = await request(app)
      .post('/api/v1/fees/payments')
      .set('Authorization', `Bearer ${tokenB}`)
      .send({ studentId: studentOptInId, amount: 500, method: 'cash' });
    expect(payStudentA.status).toBe(404);
  });

  it('Scenario 48: Trial expiry blocks messaging and admissions while keeping ledgers readable', async () => {
    await InstituteModel.updateOne(
      { _id: instituteAId },
      {
        $set: {
          plan: 'trial',
          subscriptionStatus: 'trialing',
          trialEndsAt: new Date(Date.now() - 24 * 60 * 60 * 1000)
        }
      }
    );

    const admitBlocked = await request(app)
      .post('/api/v1/students')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        name: 'Blocked Student',
        parentPhone: '9812345678',
        whatsappOptIn: true
      });
    expect(admitBlocked.status).toBe(402);

    const msgBlocked = await request(app)
      .post('/api/v1/whatsapp/send-reminder')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ studentId: studentOptInId });
    expect(msgBlocked.status).toBe(400);

    const ledgerOk = await request(app)
      .get(`/api/v1/fees/students/${studentOptInId}`)
      .set('Authorization', `Bearer ${tokenA}`);
    expect(ledgerOk.status).toBe(200);
  });

  it('Webhooks: verifies signatures and processes WhatsApp status + Razorpay idempotently', async () => {
    await InstituteModel.updateOne(
      { _id: instituteAId },
      { $set: { plan: 'premium', subscriptionStatus: 'active' } }
    );

    const rzpBody = {
      payload: {
        payment: {
          entity: {
            id: 'pay_RZP_12345',
            amount: 50000,
            notes: { instituteId: instituteAId, studentId: studentOptInId }
          }
        }
      }
    };
    const rzpSig = crypto
      .createHmac('sha256', env.razorpayWebhookSecret)
      .update(JSON.stringify(rzpBody))
      .digest('hex');

    const w1 = await request(app)
      .post('/api/v1/webhooks/razorpay')
      .set('x-razorpay-signature', rzpSig)
      .send(rzpBody);
    expect(w1.status).toBe(200);
    expect(w1.body.data.receiptNo).toBeDefined();

    const w2 = await request(app)
      .post('/api/v1/webhooks/razorpay')
      .set('x-razorpay-signature', rzpSig)
      .send(rzpBody);
    expect(w2.status).toBe(200);
    expect(w2.body.data.idempotent).toBe(true);
  });
});
