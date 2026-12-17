import dotenv from 'dotenv';

dotenv.config();

export const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  port: Number(process.env.PORT || 4000),
  mongodbUri: process.env.MONGODB_URI || '',
  mongoDataDir: process.env.MONGO_DATA_DIR || './data/mongodb',
  redisUrl: process.env.REDIS_URL || '',
  jwtSecret: process.env.JWT_SECRET || 'coaching-saas-dev-jwt-secret-change-in-prod',
  jwtRefreshSecret:
    process.env.JWT_REFRESH_SECRET || 'coaching-saas-dev-refresh-secret-change-in-prod',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '12h',
  jwtRefreshExpiresIn: process.env.JWT_REFRESH_EXPIRES_IN || '30d',
  otpProvider: process.env.OTP_PROVIDER || 'dev',
  otpApiKey: process.env.OTP_API_KEY || '',
  devOtpCode: process.env.DEV_OTP_CODE || '123456',
  whatsappMode: process.env.WHATSAPP_MODE || 'simulator',
  whatsappToken: process.env.WHATSAPP_TOKEN || '',
  whatsappPhoneId: process.env.WHATSAPP_PHONE_ID || '',
  whatsappWebhookSecret: process.env.WHATSAPP_WEBHOOK_SECRET || 'dev-whatsapp-webhook-secret',
  razorpayWebhookSecret: process.env.RAZORPAY_WEBHOOK_SECRET || 'dev-razorpay-webhook-secret',
  absenceAlertDelayMs: Number(process.env.ABSENCE_ALERT_DELAY_MS ?? 10 * 60 * 1000),
  corsOrigin: process.env.CORS_ORIGIN || '*'
};
