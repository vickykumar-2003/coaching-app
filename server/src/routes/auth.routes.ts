import { Router } from 'express';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import {
  PLAN_CATALOG,
  isValidIndianPhone,
  normalizeIndianPhone,
  type PlanTier,
  type UserRole
} from '../shared/constants.js';
import { env } from '../config/env.js';
import { AppError } from '../middleware/errorHandler.js';
import { authenticate, signTokens, type JwtTokenPayload } from '../middleware/auth.js';
import { createRateLimiter } from '../middleware/rateLimit.js';
import { InstituteModel, OtpCodeModel, UserModel, isValidObjectId } from '../models/index.js';
import { isInstituteWriteAllowed } from '../services/whatsapp.service.js';
import { recordAuditLog } from '../services/audit.service.js';

const signupSchema = z.object({
  instituteName: z.string().min(2).max(120),
  ownerName: z.string().min(2).max(100),
  phone: z.string().refine(isValidIndianPhone, 'Enter a valid 10-digit Indian mobile number'),
  email: z.string().email().optional().or(z.literal('')),
  city: z.string().max(80).optional(),
  plan: z.enum(['trial', 'basic', 'standard', 'premium']).optional().default('trial')
});

const requestOtpSchema = z.object({
  phone: z.string().refine(isValidIndianPhone, 'Enter a valid 10-digit Indian mobile number')
});

const verifyOtpSchema = z.object({
  phone: z.string().refine(isValidIndianPhone, 'Enter a valid 10-digit Indian mobile number'),
  otp: z.string().length(6, 'OTP must be 6 digits')
});

function slugify(name: string): string {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40);
  const rand = Math.random().toString(36).slice(2, 6);
  return `${base || 'institute'}-${rand}`;
}

async function sendSmsOtp(phone: string, code: string): Promise<void> {
  if (env.otpProvider === 'fast2sms' && env.otpApiKey) {
    const res = await fetch('https://www.fast2sms.com/dev/bulkV2', {
      method: 'POST',
      headers: {
        authorization: env.otpApiKey,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        route: 'otp',
        variables_values: code,
        numbers: phone
      })
    });
    if (!res.ok) {
      throw new AppError(502, 'OTP_DISPATCH_FAILED', 'Failed to send OTP via Fast2SMS');
    }
    return;
  }

  if (env.otpProvider === 'msg91' && env.otpApiKey) {
    const url = new URL('https://control.msg91.com/api/v5/otp');
    url.searchParams.set('mobile', `91${phone}`);
    url.searchParams.set('otp', code);
    if (env.otpTemplateId) url.searchParams.set('template_id', env.otpTemplateId);
    const res = await fetch(url, {
      method: 'POST',
      headers: { authkey: env.otpApiKey }
    });
    if (!res.ok) {
      throw new AppError(502, 'OTP_DISPATCH_FAILED', 'Failed to send OTP via MSG91');
    }
  }
}

export function createAuthRouter(): Router {
  const router = Router();
  const isTestEnv = Boolean(process.env.VITEST || env.nodeEnv === 'test');
  const otpLimiter = isTestEnv
    ? (_req: unknown, _res: unknown, next: () => void) => next()
    : createRateLimiter({
        windowMs: 15 * 60 * 1000,
        max: 6,
        keyFn: (req) => `${req.ip}:${String((req.body as { phone?: string })?.phone || '')}`,
        message: 'Too many OTP requests for this phone number. Please wait 15 minutes.'
      });
  const authLimiter = isTestEnv
    ? (_req: unknown, _res: unknown, next: () => void) => next()
    : createRateLimiter({
        windowMs: 15 * 60 * 1000,
        max: 25,
        message: 'Too many authentication attempts. Please try again later.'
      });

  router.post('/signup', authLimiter, async (req, res, next) => {
    try {
      const input = signupSchema.parse(req.body);
      const phone = normalizeIndianPhone(input.phone);

      const existingUser = await UserModel.findOne({ phone });
      if (existingUser) {
        throw new AppError(
          409,
          'PHONE_ALREADY_REGISTERED',
          'This mobile number is already registered. Please login with OTP.'
        );
      }

      const trialEndsAt = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000);
      const institute = await InstituteModel.create({
        name: input.instituteName.trim(),
        slug: slugify(input.instituteName),
        phone,
        email: input.email ? input.email.trim() : null,
        city: input.city?.trim() || null,
        plan: input.plan,
        subscriptionStatus: input.plan === 'trial' ? 'trialing' : 'active',
        trialEndsAt,
        whatsappFreeCredits: 100
      });

      const owner = await UserModel.create({
        instituteId: institute._id,
        name: input.ownerName.trim(),
        phone,
        role: 'owner',
        isActive: true
      });

      await recordAuditLog({
        instituteId: institute.id,
        userId: owner.id,
        action: 'INSTITUTE_SIGNED_UP',
        entityType: 'institute',
        entityId: institute.id,
        details: { plan: institute.plan, city: institute.city }
      });

      const tokens = signTokens({
        userId: owner.id,
        instituteId: institute.id,
        role: 'owner'
      });

      res.status(201).json({
        success: true,
        data: {
          user: {
            id: owner.id,
            name: owner.name,
            phone: owner.phone,
            role: owner.role
          },
          institute: institute.toJSON(),
          writeAccess: isInstituteWriteAllowed(institute),
          planInfo: PLAN_CATALOG[(institute.plan as PlanTier) || 'trial'],
          ...tokens
        }
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/request-otp', otpLimiter, async (req, res, next) => {
    try {
      const input = requestOtpSchema.parse(req.body);
      const phone = normalizeIndianPhone(input.phone);

      const user = await UserModel.findOne({ phone, isActive: true });
      if (!user) {
        throw new AppError(
          404,
          'ACCOUNT_NOT_FOUND',
          'No active account found for this phone number. Sign up as an institute or ask your owner to add you.'
        );
      }

      const code =
        env.otpProvider === 'dev'
          ? env.devOtpCode
          : String(Math.floor(100000 + Math.random() * 900000));

      await OtpCodeModel.create({
        phone,
        code,
        expiresAt: new Date(Date.now() + 10 * 60 * 1000)
      });

      await sendSmsOtp(phone, code);

      const exposeDevOtp =
        env.otpProvider === 'dev' && (env.nodeEnv !== 'production' || env.allowDevOtpInProd);

      res.json({
        success: true,
        data: {
          message: `OTP sent to +91 ${phone}`,
          ...(exposeDevOtp ? { devOtp: code } : {})
        }
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/verify-otp', authLimiter, async (req, res, next) => {
    try {
      const input = verifyOtpSchema.parse(req.body);
      const phone = normalizeIndianPhone(input.phone);

      const otpRecord = await OtpCodeModel.findOne({
        phone,
        code: input.otp,
        used: false,
        expiresAt: { $gt: new Date() }
      }).sort({ createdAt: -1 });

      if (!otpRecord) {
        throw new AppError(401, 'INVALID_OTP', 'Invalid or expired OTP');
      }

      const user = await UserModel.findOne({ phone, isActive: true });
      if (!user) {
        throw new AppError(401, 'USER_INACTIVE', 'Account not found or inactive');
      }
      const institute = await InstituteModel.findById(user.instituteId);
      if (!institute) {
        throw new AppError(401, 'INSTITUTE_NOT_FOUND', 'Institute not found');
      }

      await OtpCodeModel.updateOne({ _id: otpRecord._id }, { $set: { used: true } });

      const tokens = signTokens({
        userId: user.id,
        instituteId: institute.id,
        role: user.role as UserRole
      });

      res.json({
        success: true,
        data: {
          user: {
            id: user.id,
            name: user.name,
            phone: user.phone,
            role: user.role
          },
          institute: institute.toJSON(),
          writeAccess: isInstituteWriteAllowed(institute),
          planInfo: PLAN_CATALOG[(institute.plan as PlanTier) || 'trial'],
          ...tokens
        }
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/refresh', async (req, res, next) => {
    try {
      const refreshToken = z.string().min(1).parse(req.body?.refreshToken);
      let decoded: JwtTokenPayload;
      try {
        decoded = jwt.verify(refreshToken, env.jwtRefreshSecret) as JwtTokenPayload;
      } catch {
        throw new AppError(401, 'INVALID_REFRESH_TOKEN', 'Refresh token expired or invalid');
      }
      if (
        decoded.type !== 'refresh' ||
        !isValidObjectId(decoded.userId) ||
        !isValidObjectId(decoded.instituteId)
      ) {
        throw new AppError(401, 'INVALID_REFRESH_TOKEN', 'Invalid token type');
      }

      const user = await UserModel.findOne({
        _id: decoded.userId,
        instituteId: decoded.instituteId,
        isActive: true
      });
      if (!user) {
        throw new AppError(401, 'USER_INACTIVE', 'Account is inactive');
      }

      const tokens = signTokens({
        userId: user.id,
        instituteId: String(user.instituteId),
        role: user.role as UserRole
      });
      res.json({ success: true, data: tokens });
    } catch (err) {
      next(err);
    }
  });

  router.get('/me', authenticate, async (req, res, next) => {
    try {
      const institute = await InstituteModel.findById(req.auth!.instituteId);
      if (!institute) {
        throw new AppError(404, 'INSTITUTE_NOT_FOUND', 'Institute not found');
      }
      res.json({
        success: true,
        data: {
          user: {
            id: req.auth!.userId,
            name: req.auth!.name,
            phone: req.auth!.phone,
            role: req.auth!.role
          },
          institute: institute.toJSON(),
          writeAccess: isInstituteWriteAllowed(institute),
          planInfo: PLAN_CATALOG[(institute.plan as PlanTier) || 'trial']
        }
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
