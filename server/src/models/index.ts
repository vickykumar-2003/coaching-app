import mongoose, { Schema, type Document, type Model, type Types } from 'mongoose';

function applyIdTransform(schema: Schema) {
  const transform = (_doc: unknown, ret: Record<string, unknown>) => {
    if (ret._id !== undefined) {
      ret.id = String(ret._id);
      delete ret._id;
    }
    delete ret.__v;
    return ret;
  };
  schema.set('toJSON', { virtuals: true, versionKey: false, transform });
  schema.set('toObject', { virtuals: true, versionKey: false, transform });
}

export interface IInstitute extends Document {
  _id: Types.ObjectId;
  id: string;
  name: string;
  slug: string;
  logoUrl: string | null;
  address: string | null;
  city: string | null;
  phone: string;
  email: string | null;
  plan: string;
  subscriptionStatus: string;
  trialEndsAt: Date;
  overdueGraceDays: number;
  whatsappDailyLimit: number;
  whatsappFreeCredits: number;
  upiId: string | null;
  nextReceiptSeq: number;
  nextStudentSeq: number;
  createdAt: Date;
  updatedAt: Date;
}

const instituteSchema = new Schema<IInstitute>(
  {
    name: { type: String, required: true },
    slug: { type: String, required: true, unique: true },
    logoUrl: { type: String, default: null },
    address: { type: String, default: null },
    city: { type: String, default: null },
    phone: { type: String, required: true },
    email: { type: String, default: null },
    plan: { type: String, default: 'trial' },
    subscriptionStatus: { type: String, default: 'trialing' },
    trialEndsAt: { type: Date, required: true },
    overdueGraceDays: { type: Number, default: 7 },
    whatsappDailyLimit: { type: Number, default: 500 },
    whatsappFreeCredits: { type: Number, default: 100 },
    upiId: { type: String, default: null },
    nextReceiptSeq: { type: Number, default: 1 },
    nextStudentSeq: { type: Number, default: 1 }
  },
  { timestamps: true, collection: 'institutes' }
);
applyIdTransform(instituteSchema);

export interface IUser extends Document {
  _id: Types.ObjectId;
  id: string;
  instituteId: Types.ObjectId;
  name: string;
  phone: string;
  role: string;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const userSchema = new Schema<IUser>(
  {
    instituteId: { type: Schema.Types.ObjectId, ref: 'Institute', required: true, index: true },
    name: { type: String, required: true },
    phone: { type: String, required: true, unique: true },
    role: { type: String, default: 'teacher' },
    isActive: { type: Boolean, default: true }
  },
  { timestamps: true, collection: 'users' }
);
applyIdTransform(userSchema);

export interface IBatch extends Document {
  _id: Types.ObjectId;
  id: string;
  instituteId: Types.ObjectId;
  name: string;
  subject: string;
  daysOfWeek: string[];
  startTime: string;
  endTime: string;
  room: string | null;
  teacherId: Types.ObjectId | null;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const batchSchema = new Schema<IBatch>(
  {
    instituteId: { type: Schema.Types.ObjectId, ref: 'Institute', required: true, index: true },
    name: { type: String, required: true },
    subject: { type: String, required: true },
    daysOfWeek: { type: [String], default: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] },
    startTime: { type: String, required: true },
    endTime: { type: String, required: true },
    room: { type: String, default: null },
    teacherId: { type: Schema.Types.ObjectId, ref: 'User', default: null, index: true },
    isActive: { type: Boolean, default: true }
  },
  { timestamps: true, collection: 'batches' }
);
applyIdTransform(batchSchema);

export interface IStudent extends Document {
  _id: Types.ObjectId;
  id: string;
  instituteId: Types.ObjectId;
  studentCode: string;
  name: string;
  parentName: string | null;
  parentPhone: string;
  whatsappOptIn: boolean;
  whatsappOptInAt: Date | null;
  classGrade: string | null;
  photoUrl: string | null;
  admissionDate: Date;
  monthlyFee: number | null;
  notes: string | null;
  status: string;
  batchIds: Types.ObjectId[];
  createdAt: Date;
  updatedAt: Date;
}

const studentSchema = new Schema<IStudent>(
  {
    instituteId: { type: Schema.Types.ObjectId, ref: 'Institute', required: true },
    studentCode: { type: String, required: true },
    name: { type: String, required: true },
    parentName: { type: String, default: null },
    parentPhone: { type: String, required: true },
    whatsappOptIn: { type: Boolean, default: true },
    whatsappOptInAt: { type: Date, default: null },
    classGrade: { type: String, default: null },
    photoUrl: { type: String, default: null },
    admissionDate: { type: Date, default: () => new Date() },
    monthlyFee: { type: Number, default: null },
    notes: { type: String, default: null },
    status: { type: String, default: 'active' },
    batchIds: [{ type: Schema.Types.ObjectId, ref: 'Batch' }]
  },
  { timestamps: true, collection: 'students' }
);
studentSchema.index({ instituteId: 1, studentCode: 1 }, { unique: true });
studentSchema.index({ instituteId: 1, status: 1 });
studentSchema.index({ instituteId: 1, parentPhone: 1 });
studentSchema.index({ instituteId: 1, batchIds: 1 });
applyIdTransform(studentSchema);

export interface IFeePlan extends Document {
  _id: Types.ObjectId;
  id: string;
  instituteId: Types.ObjectId;
  studentId: Types.ObjectId;
  title: string;
  totalAmount: number;
  installments: number;
  frequency: string;
  startDate: Date;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const feePlanSchema = new Schema<IFeePlan>(
  {
    instituteId: { type: Schema.Types.ObjectId, ref: 'Institute', required: true },
    studentId: { type: Schema.Types.ObjectId, ref: 'Student', required: true },
    title: { type: String, default: 'Tuition Fee Plan' },
    totalAmount: { type: Number, required: true },
    installments: { type: Number, required: true },
    frequency: { type: String, default: 'monthly' },
    startDate: { type: Date, required: true },
    isActive: { type: Boolean, default: true }
  },
  { timestamps: true, collection: 'fee_plans' }
);
feePlanSchema.index({ instituteId: 1, studentId: 1 });
applyIdTransform(feePlanSchema);

export interface IFeeDue extends Document {
  _id: Types.ObjectId;
  id: string;
  instituteId: Types.ObjectId;
  feePlanId: Types.ObjectId;
  studentId: Types.ObjectId;
  installmentNo: number;
  dueDate: Date;
  amount: number;
  paidAmount: number;
  status: string;
  lastReminderAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const feeDueSchema = new Schema<IFeeDue>(
  {
    instituteId: { type: Schema.Types.ObjectId, ref: 'Institute', required: true },
    feePlanId: { type: Schema.Types.ObjectId, ref: 'FeePlan', required: true },
    studentId: { type: Schema.Types.ObjectId, ref: 'Student', required: true, index: true },
    installmentNo: { type: Number, required: true },
    dueDate: { type: Date, required: true },
    amount: { type: Number, required: true },
    paidAmount: { type: Number, default: 0 },
    status: { type: String, default: 'pending' },
    lastReminderAt: { type: Date, default: null }
  },
  { timestamps: true, collection: 'fee_dues' }
);
feeDueSchema.index({ status: 1, dueDate: 1 });
feeDueSchema.index({ instituteId: 1, status: 1, dueDate: 1 });
applyIdTransform(feeDueSchema);

export interface IPaymentAllocation {
  feeDueId: Types.ObjectId;
  amount: number;
}

export interface IPayment extends Document {
  _id: Types.ObjectId;
  id: string;
  instituteId: Types.ObjectId;
  studentId: Types.ObjectId;
  feeDueId: Types.ObjectId | null;
  amount: number;
  method: string;
  reference: string | null;
  receiptNo: string;
  collectedBy: Types.ObjectId | null;
  paidAt: Date;
  allocations: IPaymentAllocation[];
  createdAt: Date;
}

const paymentSchema = new Schema<IPayment>(
  {
    instituteId: { type: Schema.Types.ObjectId, ref: 'Institute', required: true },
    studentId: { type: Schema.Types.ObjectId, ref: 'Student', required: true },
    feeDueId: { type: Schema.Types.ObjectId, ref: 'FeeDue', default: null },
    amount: { type: Number, required: true },
    method: { type: String, required: true },
    reference: { type: String, default: null },
    receiptNo: { type: String, required: true },
    collectedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    paidAt: { type: Date, default: () => new Date() },
    allocations: [
      {
        feeDueId: { type: Schema.Types.ObjectId, ref: 'FeeDue', required: true },
        amount: { type: Number, required: true },
        _id: false
      }
    ]
  },
  { timestamps: { createdAt: true, updatedAt: false }, collection: 'payments' }
);
paymentSchema.index({ instituteId: 1, receiptNo: 1 }, { unique: true });
paymentSchema.index({ studentId: 1, paidAt: -1 });
paymentSchema.index({ instituteId: 1, paidAt: -1 });
applyIdTransform(paymentSchema);

export interface IAttendance extends Document {
  _id: Types.ObjectId;
  id: string;
  instituteId: Types.ObjectId;
  batchId: Types.ObjectId;
  studentId: Types.ObjectId;
  date: Date;
  status: string;
  markedBy: Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

const attendanceSchema = new Schema<IAttendance>(
  {
    instituteId: { type: Schema.Types.ObjectId, ref: 'Institute', required: true },
    batchId: { type: Schema.Types.ObjectId, ref: 'Batch', required: true },
    studentId: { type: Schema.Types.ObjectId, ref: 'Student', required: true },
    date: { type: Date, required: true },
    status: { type: String, required: true },
    markedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null }
  },
  { timestamps: true, collection: 'attendance' }
);
attendanceSchema.index({ studentId: 1, batchId: 1, date: 1 }, { unique: true });
attendanceSchema.index({ instituteId: 1, date: 1 });
attendanceSchema.index({ batchId: 1, date: 1 });
applyIdTransform(attendanceSchema);

// Phase 2 reserved models
export interface ITest extends Document {
  instituteId: Types.ObjectId;
  batchId: Types.ObjectId;
  name: string;
  maxMarks: number;
  testDate: Date;
}
const testSchema = new Schema<ITest>(
  {
    instituteId: { type: Schema.Types.ObjectId, ref: 'Institute', required: true },
    batchId: { type: Schema.Types.ObjectId, ref: 'Batch', required: true },
    name: { type: String, required: true },
    maxMarks: { type: Number, required: true },
    testDate: { type: Date, required: true }
  },
  { timestamps: true, collection: 'tests' }
);
applyIdTransform(testSchema);

export interface ITestMark extends Document {
  testId: Types.ObjectId;
  studentId: Types.ObjectId;
  marksObtained: number;
}
const testMarkSchema = new Schema<ITestMark>(
  {
    testId: { type: Schema.Types.ObjectId, ref: 'Test', required: true },
    studentId: { type: Schema.Types.ObjectId, ref: 'Student', required: true },
    marksObtained: { type: Number, required: true }
  },
  { collection: 'test_marks' }
);
testMarkSchema.index({ testId: 1, studentId: 1 }, { unique: true });
applyIdTransform(testMarkSchema);

export interface IHomework extends Document {
  instituteId: Types.ObjectId;
  batchId: Types.ObjectId;
  postedBy: Types.ObjectId | null;
  title: string;
  description: string | null;
  attachmentUrl: string | null;
  dueDate: Date;
}
const homeworkSchema = new Schema<IHomework>(
  {
    instituteId: { type: Schema.Types.ObjectId, ref: 'Institute', required: true },
    batchId: { type: Schema.Types.ObjectId, ref: 'Batch', required: true },
    postedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    title: { type: String, required: true },
    description: { type: String, default: null },
    attachmentUrl: { type: String, default: null },
    dueDate: { type: Date, required: true }
  },
  { timestamps: true, collection: 'homework' }
);
applyIdTransform(homeworkSchema);

export interface IMessage extends Document {
  _id: Types.ObjectId;
  id: string;
  instituteId: Types.ObjectId;
  studentId: Types.ObjectId | null;
  channel: string;
  template: string;
  body: string;
  recipientPhone: string;
  status: string;
  failureReason: string | null;
  providerMsgId: string | null;
  cost: number;
  jobKey: string | null;
  sentAt: Date | null;
  deliveredAt: Date | null;
  readAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const messageSchema = new Schema<IMessage>(
  {
    instituteId: { type: Schema.Types.ObjectId, ref: 'Institute', required: true },
    studentId: { type: Schema.Types.ObjectId, ref: 'Student', default: null },
    channel: { type: String, default: 'whatsapp' },
    template: { type: String, required: true },
    body: { type: String, required: true },
    recipientPhone: { type: String, required: true },
    status: { type: String, default: 'queued' },
    failureReason: { type: String, default: null },
    providerMsgId: { type: String, default: undefined },
    cost: { type: Number, default: 0.45 },
    jobKey: { type: String, default: null },
    sentAt: { type: Date, default: null },
    deliveredAt: { type: Date, default: null },
    readAt: { type: Date, default: null }
  },
  { timestamps: true, collection: 'messages' }
);
messageSchema.index({ providerMsgId: 1 }, { unique: true, sparse: true });
messageSchema.index({ instituteId: 1, createdAt: -1 });
messageSchema.index({ jobKey: 1 });
applyIdTransform(messageSchema);

export interface IAuditLog extends Document {
  _id: Types.ObjectId;
  id: string;
  instituteId: Types.ObjectId;
  userId: Types.ObjectId | null;
  action: string;
  entityType: string;
  entityId: string | null;
  details: Record<string, unknown>;
  createdAt: Date;
}

const auditLogSchema = new Schema<IAuditLog>(
  {
    instituteId: { type: Schema.Types.ObjectId, ref: 'Institute', required: true },
    userId: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    action: { type: String, required: true },
    entityType: { type: String, required: true },
    entityId: { type: String, default: null },
    details: { type: Schema.Types.Mixed, default: {} }
  },
  { timestamps: { createdAt: true, updatedAt: false }, collection: 'audit_logs' }
);
auditLogSchema.index({ instituteId: 1, createdAt: -1 });
applyIdTransform(auditLogSchema);

export interface IOtpCode extends Document {
  phone: string;
  code: string;
  expiresAt: Date;
  used: boolean;
  createdAt: Date;
}

const otpCodeSchema = new Schema<IOtpCode>(
  {
    phone: { type: String, required: true },
    code: { type: String, required: true },
    expiresAt: { type: Date, required: true },
    used: { type: Boolean, default: false }
  },
  { timestamps: { createdAt: true, updatedAt: false }, collection: 'otp_codes' }
);
otpCodeSchema.index({ phone: 1, createdAt: -1 });
applyIdTransform(otpCodeSchema);

export interface IJobQueue extends Document {
  _id: Types.ObjectId;
  id: string;
  queue: string;
  name: string;
  jobKey: string | null;
  payload: Record<string, unknown>;
  status: string;
  attempts: number;
  maxAttempts: number;
  runAt: Date;
  lastError: string | null;
  createdAt: Date;
  updatedAt: Date;
}

const jobQueueSchema = new Schema<IJobQueue>(
  {
    queue: { type: String, required: true },
    name: { type: String, required: true },
    jobKey: { type: String, default: undefined },
    payload: { type: Schema.Types.Mixed, required: true },
    status: { type: String, default: 'pending' },
    attempts: { type: Number, default: 0 },
    maxAttempts: { type: Number, default: 3 },
    runAt: { type: Date, default: () => new Date() },
    lastError: { type: String, default: null }
  },
  { timestamps: true, collection: 'job_queue' }
);
jobQueueSchema.index({ jobKey: 1 }, { unique: true, sparse: true });
jobQueueSchema.index({ queue: 1, status: 1, runAt: 1 });
applyIdTransform(jobQueueSchema);

export const InstituteModel: Model<IInstitute> =
  mongoose.models.Institute || mongoose.model<IInstitute>('Institute', instituteSchema);
export const UserModel: Model<IUser> =
  mongoose.models.User || mongoose.model<IUser>('User', userSchema);
export const BatchModel: Model<IBatch> =
  mongoose.models.Batch || mongoose.model<IBatch>('Batch', batchSchema);
export const StudentModel: Model<IStudent> =
  mongoose.models.Student || mongoose.model<IStudent>('Student', studentSchema);
export const FeePlanModel: Model<IFeePlan> =
  mongoose.models.FeePlan || mongoose.model<IFeePlan>('FeePlan', feePlanSchema);
export const FeeDueModel: Model<IFeeDue> =
  mongoose.models.FeeDue || mongoose.model<IFeeDue>('FeeDue', feeDueSchema);
export const PaymentModel: Model<IPayment> =
  mongoose.models.Payment || mongoose.model<IPayment>('Payment', paymentSchema);
export const AttendanceModel: Model<IAttendance> =
  mongoose.models.Attendance || mongoose.model<IAttendance>('Attendance', attendanceSchema);
export const TestModel: Model<ITest> =
  mongoose.models.Test || mongoose.model<ITest>('Test', testSchema);
export const TestMarkModel: Model<ITestMark> =
  mongoose.models.TestMark || mongoose.model<ITestMark>('TestMark', testMarkSchema);
export const HomeworkModel: Model<IHomework> =
  mongoose.models.Homework || mongoose.model<IHomework>('Homework', homeworkSchema);
export const MessageModel: Model<IMessage> =
  mongoose.models.Message || mongoose.model<IMessage>('Message', messageSchema);
export const AuditLogModel: Model<IAuditLog> =
  mongoose.models.AuditLog || mongoose.model<IAuditLog>('AuditLog', auditLogSchema);
export const OtpCodeModel: Model<IOtpCode> =
  mongoose.models.OtpCode || mongoose.model<IOtpCode>('OtpCode', otpCodeSchema);
export const JobQueueModel: Model<IJobQueue> =
  mongoose.models.JobQueue || mongoose.model<IJobQueue>('JobQueue', jobQueueSchema);

export function isValidObjectId(id: string): boolean {
  return mongoose.Types.ObjectId.isValid(id);
}
