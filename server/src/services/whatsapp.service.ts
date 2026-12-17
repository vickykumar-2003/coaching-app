import crypto from 'node:crypto';
import mongoose from 'mongoose';
import {
  PLAN_CATALOG,
  WHATSAPP_COST_PER_MSG_INR,
  renderWhatsAppTemplate,
  type MessageTemplateKey,
  type PlanTier
} from '../shared/constants.js';
import { env } from '../config/env.js';
import { InstituteModel, MessageModel, StudentModel } from '../models/index.js';

export function isInstituteWriteAllowed(institute: {
  plan: string;
  subscriptionStatus: string;
  trialEndsAt: Date;
}): { allowed: boolean; reason?: string } {
  if (institute.subscriptionStatus === 'active') {
    return { allowed: true };
  }
  if (institute.subscriptionStatus === 'trialing') {
    if (new Date() <= new Date(institute.trialEndsAt)) {
      return { allowed: true };
    }
    return {
      allowed: false,
      reason:
        'Your 14-day free trial has expired. Data is in read-only mode; upgrade a plan to resume WhatsApp messaging and new admissions.'
    };
  }
  return {
    allowed: false,
    reason:
      'Subscription is inactive. Please activate a plan to resume WhatsApp messaging and new admissions.'
  };
}

export async function prepareAndLogWhatsAppMessage(params: {
  instituteId: string;
  studentId?: string | null;
  template: MessageTemplateKey;
  variables: Record<string, string | number | undefined>;
  jobKey?: string | null;
  recipientPhone?: string;
}): Promise<{
  queued: boolean;
  blockedReason?: string;
  message?: { id: string; body: string; status: string };
}> {
  const institute = await InstituteModel.findById(params.instituteId);
  if (!institute) {
    return { queued: false, blockedReason: 'Institute not found' };
  }

  const writeAccess = isInstituteWriteAllowed(institute);
  if (!writeAccess.allowed) {
    return { queued: false, blockedReason: writeAccess.reason };
  }

  let phone = params.recipientPhone || '';
  if (params.studentId) {
    const student = await StudentModel.findOne({
      _id: params.studentId,
      instituteId: params.instituteId
    });
    if (!student) {
      return { queued: false, blockedReason: 'Student not found' };
    }
    if (!student.whatsappOptIn) {
      return {
        queued: false,
        blockedReason: 'Parent has not opted in to WhatsApp notifications on the admission form'
      };
    }
    phone = student.parentPhone;
  }

  if (!phone) {
    return { queued: false, blockedReason: 'Missing recipient phone number' };
  }

  const startOfDay = new Date();
  startOfDay.setUTCHours(0, 0, 0, 0);
  const sentToday = await MessageModel.countDocuments({
    instituteId: params.instituteId,
    createdAt: { $gte: startOfDay },
    status: { $in: ['queued', 'sent', 'delivered', 'read'] }
  });
  if (sentToday >= institute.whatsappDailyLimit) {
    return {
      queued: false,
      blockedReason: `Daily WhatsApp limit (${institute.whatsappDailyLimit} messages/day) reached`
    };
  }

  const planDef = PLAN_CATALOG[(institute.plan as PlanTier) || 'trial'] ?? PLAN_CATALOG.trial;
  if (institute.plan === 'trial') {
    const totalTrialMsgs = await MessageModel.countDocuments({
      instituteId: params.instituteId,
      status: { $in: ['sent', 'delivered', 'read'] }
    });
    if (totalTrialMsgs >= institute.whatsappFreeCredits) {
      return {
        queued: false,
        blockedReason: `Free trial limit of ${institute.whatsappFreeCredits} WhatsApp messages reached. Upgrade to continue sending.`
      };
    }
  } else {
    void planDef;
  }

  const body = renderWhatsAppTemplate(params.template, {
    institute_name: institute.name,
    ...params.variables
  });

  const message = await MessageModel.create({
    instituteId: params.instituteId,
    studentId: params.studentId ?? null,
    channel: 'whatsapp',
    template: params.template,
    body,
    recipientPhone: phone,
    status: 'queued',
    cost: WHATSAPP_COST_PER_MSG_INR,
    jobKey: params.jobKey ?? null
  });

  return {
    queued: true,
    message: {
      id: message.id,
      body: message.body,
      status: message.status
    }
  };
}

export async function dispatchWhatsAppMessage(messageId: string): Promise<void> {
  const msg = await MessageModel.findById(messageId);
  if (
    !msg ||
    msg.status === 'cancelled' ||
    msg.status === 'sent' ||
    msg.status === 'delivered' ||
    msg.status === 'read'
  ) {
    return;
  }

  if (msg.studentId) {
    const student = await StudentModel.findById(msg.studentId);
    if (student && !student.whatsappOptIn) {
      await MessageModel.updateOne(
        { _id: msg._id },
        { $set: { status: 'cancelled', failureReason: 'Parent opted out before dispatch' } }
      );
      return;
    }
  }

  if (env.whatsappMode === 'meta_cloud' && env.whatsappToken && env.whatsappPhoneId) {
    const recipient = msg.recipientPhone.startsWith('91')
      ? msg.recipientPhone
      : `91${msg.recipientPhone}`;
    const response = await fetch(
      `https://graph.facebook.com/v21.0/${env.whatsappPhoneId}/messages`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${env.whatsappToken}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          messaging_product: 'whatsapp',
          to: recipient,
          type: 'text',
          text: { body: msg.body }
        })
      }
    );

    if (!response.ok) {
      const errorText = await response.text();
      await MessageModel.updateOne(
        { _id: msg._id },
        {
          $set: {
            status: 'failed',
            failureReason: `Meta Cloud API ${response.status}: ${errorText.slice(0, 300)}`
          }
        }
      );
      throw new Error(`WhatsApp Cloud API error: ${response.status}`);
    }

    const data = (await response.json()) as { messages?: Array<{ id: string }> };
    const providerMsgId = data.messages?.[0]?.id ?? `wamid.meta.${crypto.randomUUID()}`;
    await MessageModel.updateOne(
      { _id: msg._id },
      { $set: { status: 'sent', providerMsgId, sentAt: new Date(), failureReason: null } }
    );
    return;
  }

  const providerMsgId = `wamid.sim.${crypto.randomUUID()}`;
  await MessageModel.updateOne(
    { _id: msg._id },
    { $set: { status: 'sent', providerMsgId, sentAt: new Date(), failureReason: null } }
  );

  setTimeout(() => {
    if (mongoose.connection.readyState === 1) {
      void MessageModel.updateOne(
        { _id: msg._id, status: 'sent' },
        { $set: { status: 'delivered', deliveredAt: new Date() } }
      ).catch(() => {});
    }
  }, 600);
}

export function verifyWebhookSignature(
  rawBody: string,
  signatureHeader: string | undefined,
  secret: string
): boolean {
  if (!signatureHeader) return false;
  const expected =
    'sha256=' + crypto.createHmac('sha256', secret).update(rawBody, 'utf8').digest('hex');
  const sigBuf = Buffer.from(signatureHeader);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length) return false;
  return crypto.timingSafeEqual(sigBuf, expBuf);
}
