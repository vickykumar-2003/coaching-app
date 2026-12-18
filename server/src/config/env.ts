import dotenv from 'dotenv';

dotenv.config();

const DEFAULT_JWT_SECRET = 'coaching-saas-dev-jwt-secret-change-in-prod';
const DEFAULT_REFRESH_SECRET = 'coaching-saas-dev-refresh-secret-change-in-prod';

export const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  port: Number(process.env.PORT || 4000),
  mongodbUri: process.env.MONGODB_URI || '',
  mongoDataDir: process.env.MONGO_DATA_DIR || './data/mongodb',
  redisUrl: process.env.REDIS_URL || '',
  jwtSecret: process.env.JWT_SECRET || DEFAULT_JWT_SECRET,
  jwtRefreshSecret: process.env.JWT_REFRESH_SECRET || DEFAULT_REFRESH_SECRET,
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '12h',
  jwtRefreshExpiresIn: process.env.JWT_REFRESH_EXPIRES_IN || '30d',
  otpProvider: process.env.OTP_PROVIDER || 'dev',
  otpApiKey: process.env.OTP_API_KEY || '',
  otpTemplateId: process.env.OTP_TEMPLATE_ID || '',
  devOtpCode: process.env.DEV_OTP_CODE || '123456',
  allowDevOtpInProd: process.env.ALLOW_DEV_OTP === 'true',
  seedDemo: process.env.SEED_DEMO !== 'false',
  serveClient: process.env.SERVE_CLIENT === 'true',
  whatsappMode: process.env.WHATSAPP_MODE || 'simulator',
  whatsappToken: process.env.WHATSAPP_TOKEN || '',
  whatsappPhoneId: process.env.WHATSAPP_PHONE_ID || '',
  whatsappWebhookSecret: process.env.WHATSAPP_WEBHOOK_SECRET || 'dev-whatsapp-webhook-secret',
  razorpayWebhookSecret: process.env.RAZORPAY_WEBHOOK_SECRET || 'dev-razorpay-webhook-secret',
  absenceAlertDelayMs: Number(process.env.ABSENCE_ALERT_DELAY_MS ?? 10 * 60 * 1000),
  corsOrigin: process.env.CORS_ORIGIN || '*'
};

export function validateProductionEnv(): void {
  if (env.nodeEnv !== 'production') return;

  const problems: string[] = [];
  if (!env.mongodbUri.trim()) {
    problems.push('MONGODB_URI is required in production');
  }
  if (
    !env.jwtSecret ||
    env.jwtSecret === DEFAULT_JWT_SECRET ||
    env.jwtSecret.includes('change-me') ||
    env.jwtSecret.length < 24
  ) {
    problems.push('JWT_SECRET must be a strong secret (>= 24 chars) in production');
  }
  if (
    !env.jwtRefreshSecret ||
    env.jwtRefreshSecret === DEFAULT_REFRESH_SECRET ||
    env.jwtRefreshSecret.includes('change-me') ||
    env.jwtRefreshSecret.length < 24
  ) {
    problems.push('JWT_REFRESH_SECRET must be a strong secret (>= 24 chars) in production');
  }
  if (env.otpProvider === 'dev' && !env.allowDevOtpInProd) {
    problems.push(
      'OTP_PROVIDER cannot be "dev" in production (set OTP_PROVIDER=msg91|fast2sms with OTP_API_KEY, or ALLOW_DEV_OTP=true for staging)'
    );
  }

  if (problems.length > 0) {
    throw new Error(`Production environment validation failed:\n- ${problems.join('\n- ')}`);
  }
}
