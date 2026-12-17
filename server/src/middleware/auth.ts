import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { PLAN_CATALOG, type PlanTier, type UserRole } from '../shared/constants.js';
import { env } from '../config/env.js';
import { AppError } from './errorHandler.js';
import { InstituteModel, UserModel, isValidObjectId } from '../models/index.js';
import { isInstituteWriteAllowed } from '../services/whatsapp.service.js';

export interface AuthContext {
  userId: string;
  instituteId: string;
  role: UserRole;
  name: string;
  phone: string;
}

declare global {
  namespace Express {
    interface Request {
      auth?: AuthContext;
      institute?: {
        id: string;
        name: string;
        plan: string;
        subscriptionStatus: string;
        trialEndsAt: Date;
        overdueGraceDays: number;
        whatsappDailyLimit: number;
        upiId: string | null;
      };
    }
  }
}

export interface JwtTokenPayload {
  userId: string;
  instituteId: string;
  role: UserRole;
  type: 'access' | 'refresh';
}

export function signTokens(payload: { userId: string; instituteId: string; role: UserRole }) {
  const accessToken = jwt.sign(
    { ...payload, type: 'access' } satisfies JwtTokenPayload,
    env.jwtSecret,
    { expiresIn: env.jwtExpiresIn as jwt.SignOptions['expiresIn'] }
  );
  const refreshToken = jwt.sign(
    { ...payload, type: 'refresh' } satisfies JwtTokenPayload,
    env.jwtRefreshSecret,
    { expiresIn: env.jwtRefreshExpiresIn as jwt.SignOptions['expiresIn'] }
  );
  return { accessToken, refreshToken };
}

export async function authenticate(req: Request, _res: Response, next: NextFunction) {
  try {
    const header = req.headers.authorization;
    if (!header || !header.startsWith('Bearer ')) {
      throw new AppError(401, 'UNAUTHORIZED', 'Missing or invalid authorization token');
    }
    const token = header.slice(7).trim();
    let decoded: JwtTokenPayload;
    try {
      decoded = jwt.verify(token, env.jwtSecret) as JwtTokenPayload;
    } catch {
      throw new AppError(401, 'INVALID_TOKEN', 'Session expired or invalid token');
    }

    if (
      decoded.type !== 'access' ||
      !decoded.userId ||
      !decoded.instituteId ||
      !isValidObjectId(decoded.userId) ||
      !isValidObjectId(decoded.instituteId)
    ) {
      throw new AppError(401, 'INVALID_TOKEN', 'Invalid access token payload');
    }

    const user = await UserModel.findOne({
      _id: decoded.userId,
      instituteId: decoded.instituteId,
      isActive: true
    });
    if (!user) {
      throw new AppError(401, 'USER_INACTIVE', 'User account is inactive or not found');
    }

    const institute = await InstituteModel.findById(decoded.instituteId);
    if (!institute) {
      throw new AppError(401, 'INSTITUTE_NOT_FOUND', 'Institute not found');
    }

    req.auth = {
      userId: user.id,
      instituteId: String(user.instituteId),
      role: user.role as UserRole,
      name: user.name,
      phone: user.phone
    };
    req.institute = {
      id: institute.id,
      name: institute.name,
      plan: institute.plan,
      subscriptionStatus: institute.subscriptionStatus,
      trialEndsAt: institute.trialEndsAt,
      overdueGraceDays: institute.overdueGraceDays,
      whatsappDailyLimit: institute.whatsappDailyLimit,
      upiId: institute.upiId
    };

    next();
  } catch (err) {
    next(err);
  }
}

export function requireRole(...allowedRoles: UserRole[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.auth) {
      return next(new AppError(401, 'UNAUTHORIZED', 'Authentication required'));
    }
    if (!allowedRoles.includes(req.auth.role)) {
      return next(
        new AppError(
          403,
          'FORBIDDEN',
          `Role '${req.auth.role}' does not have permission to access this resource`
        )
      );
    }
    next();
  };
}

export function requireActiveSubscription(req: Request, _res: Response, next: NextFunction) {
  if (!req.institute) {
    return next(new AppError(401, 'UNAUTHORIZED', 'Institute context missing'));
  }
  const check = isInstituteWriteAllowed(req.institute);
  if (!check.allowed) {
    return next(new AppError(402, 'SUBSCRIPTION_REQUIRED', check.reason || 'Subscription required'));
  }
  next();
}

export function requirePlanFeature(feature: 'excelExports' | 'multiBatchReports') {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.institute) {
      return next(new AppError(401, 'UNAUTHORIZED', 'Institute context missing'));
    }
    const tier = (req.institute.plan as PlanTier) || 'trial';
    const planDef = PLAN_CATALOG[tier] ?? PLAN_CATALOG.trial;
    if (!planDef[feature]) {
      return next(
        new AppError(
          403,
          'PLAN_UPGRADE_REQUIRED',
          `This feature requires Standard or Premium plan (current plan: ${planDef.name}).`
        )
      );
    }
    next();
  };
}
