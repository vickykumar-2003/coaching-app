export type UserRole = 'owner' | 'admin' | 'teacher';

export type PlanTier = 'trial' | 'basic' | 'standard' | 'premium' | 'custom';

export type StudentStatus = 'active' | 'inactive';

export type FeeFrequency = 'monthly' | 'quarterly' | 'one_time';

export type DueStatus = 'pending' | 'partial' | 'paid' | 'overdue';

export type PaymentMethod = 'cash' | 'upi' | 'bank' | 'cheque';

export type AttendanceStatus = 'present' | 'absent' | 'late' | 'leave';

export type MessageStatus = 'queued' | 'sent' | 'delivered' | 'read' | 'failed' | 'cancelled';

export type MessageTemplateKey =
  | 'fee_due_soon'
  | 'fee_overdue'
  | 'fee_receipt'
  | 'absent_alert'
  | 'homework_posted'
  | 'test_marks';

export interface PlanDefinition {
  tier: PlanTier;
  name: string;
  priceMonthlyInr: number;
  maxStudents: number | null;
  monthlyWhatsappLimitPerStudent: number;
  excelExports: boolean;
  multiBatchReports: boolean;
  prioritySupport: boolean;
  description: string;
}

export const PLAN_CATALOG: Record<PlanTier, PlanDefinition> = {
  trial: {
    tier: 'trial',
    name: '14-Day Free Trial',
    priceMonthlyInr: 0,
    maxStudents: 150,
    monthlyWhatsappLimitPerStudent: 30,
    excelExports: true,
    multiBatchReports: true,
    prioritySupport: false,
    description: '14-day full-feature trial with 100 free WhatsApp messages'
  },
  basic: {
    tier: 'basic',
    name: 'Basic',
    priceMonthlyInr: 3000,
    maxStudents: 50,
    monthlyWhatsappLimitPerStudent: 30,
    excelExports: false,
    multiBatchReports: false,
    prioritySupport: false,
    description: 'Up to 50 students — All MVP features, 30 msgs/student/month'
  },
  standard: {
    tier: 'standard',
    name: 'Standard',
    priceMonthlyInr: 5000,
    maxStudents: 150,
    monthlyWhatsappLimitPerStudent: 30,
    excelExports: true,
    multiBatchReports: false,
    prioritySupport: false,
    description: 'Up to 150 students — Everything in Basic + Excel exports'
  },
  premium: {
    tier: 'premium',
    name: 'Premium',
    priceMonthlyInr: 10000,
    maxStudents: 400,
    monthlyWhatsappLimitPerStudent: 30,
    excelExports: true,
    multiBatchReports: true,
    prioritySupport: true,
    description: 'Up to 400 students — Everything + priority support + multi-batch reports'
  },
  custom: {
    tier: 'custom',
    name: 'Enterprise / Custom',
    priceMonthlyInr: 15000,
    maxStudents: null,
    monthlyWhatsappLimitPerStudent: 50,
    excelExports: true,
    multiBatchReports: true,
    prioritySupport: true,
    description: '400+ students — Custom pricing & multi-branch readiness'
  }
};

export interface WhatsAppTemplateMeta {
  key: MessageTemplateKey;
  category: 'Utility';
  trigger: string;
  sample: string;
  variables: string[];
}

export const WHATSAPP_TEMPLATES: Record<MessageTemplateKey, WhatsAppTemplateMeta> = {
  fee_due_soon: {
    key: 'fee_due_soon',
    category: 'Utility',
    trigger: '3 days before due date',
    sample:
      'Namaste {{parent_name}}, {{student_name}} ki fees Rs {{amount}} ({{due_date}}) tak jama karni hai. UPI link: {{link}} — {{institute_name}}',
    variables: ['parent_name', 'student_name', 'amount', 'due_date', 'link', 'institute_name']
  },
  fee_overdue: {
    key: 'fee_overdue',
    category: 'Utility',
    trigger: 'Weekly until paid',
    sample:
      'Reminder: {{student_name}} ki fees Rs {{amount}} overdue hai ({{due_date}}). Kripya jaldi payment karein. — {{institute_name}}',
    variables: ['student_name', 'amount', 'due_date', 'institute_name']
  },
  fee_receipt: {
    key: 'fee_receipt',
    category: 'Utility',
    trigger: 'On payment recording',
    sample:
      'Payment received: Rs {{amount}} for {{student_name}}. Receipt {{receipt_no}}. Thank you! — {{institute_name}}',
    variables: ['amount', 'student_name', 'receipt_no', 'institute_name']
  },
  absent_alert: {
    key: 'absent_alert',
    category: 'Utility',
    trigger: 'Attendance marked absent (after 10-min grace window)',
    sample: 'Aaj {{student_name}} {{batch_name}} mein absent tha. — {{institute_name}}',
    variables: ['student_name', 'batch_name', 'institute_name']
  },
  homework_posted: {
    key: 'homework_posted',
    category: 'Utility',
    trigger: 'Teacher posts homework (Phase 2 ready)',
    sample: '{{student_name}} ka homework: {{title}}. Due: {{due_date}}',
    variables: ['student_name', 'title', 'due_date']
  },
  test_marks: {
    key: 'test_marks',
    category: 'Utility',
    trigger: 'Marks published (Phase 2 ready)',
    sample: '{{student_name}} ne {{test_name}} mein {{marks}}/{{max_marks}} score kiya.',
    variables: ['student_name', 'test_name', 'marks', 'max_marks']
  }
};

export const WHATSAPP_COST_PER_MSG_INR = 0.45;

export interface ApiErrorEnvelope {
  success: false;
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
}

export interface ApiSuccessEnvelope<T> {
  success: true;
  data: T;
  meta?: {
    nextCursor?: string | null;
    total?: number;
  };
}

export function renderWhatsAppTemplate(
  key: MessageTemplateKey,
  vars: Record<string, string | number | undefined>
): string {
  const tpl = WHATSAPP_TEMPLATES[key].sample;
  return tpl.replace(/\{\{(\w+)\}\}/g, (_, k: string) => {
    const val = vars[k];
    return val !== undefined && val !== null ? String(val) : '';
  });
}

export function isValidIndianPhone(phone: string): boolean {
  const normalized = normalizeIndianPhone(phone);
  return /^[6-9]\d{9}$/.test(normalized);
}

export function normalizeIndianPhone(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) {
    return digits.slice(2);
  }
  if (digits.length === 11 && digits.startsWith('0')) {
    return digits.slice(1);
  }
  return digits;
}

export function formatInr(amount: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0
  }).format(amount);
}

export function buildWaMeUrl(phone: string, text: string): string {
  const normalized = normalizeIndianPhone(phone);
  const fullNumber = normalized.length === 10 ? `91${normalized}` : phone.replace(/\D/g, '');
  return `https://wa.me/${fullNumber}?text=${encodeURIComponent(text)}`;
}
