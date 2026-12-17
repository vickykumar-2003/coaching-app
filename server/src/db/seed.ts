import {
  AttendanceModel,
  BatchModel,
  FeeDueModel,
  FeePlanModel,
  InstituteModel,
  MessageModel,
  StudentModel,
  UserModel
} from '../models/index.js';
import {
  addMonthsUtc,
  computeDueStatus,
  recordPaymentTransaction,
  toUtcDateOnly
} from '../services/fee.service.js';

export async function ensureDemoSeed(): Promise<void> {
  const count = await InstituteModel.countDocuments();
  if (count > 0) return;

  const now = new Date();
  const today = toUtcDateOnly(now);
  const trialEndsAt = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000);

  const institute = await InstituteModel.create({
    name: 'Apex Science Academy',
    slug: 'apex-science-academy',
    address: '24, Talwandi Circle, Near Commerce College',
    city: 'Kota, Rajasthan',
    phone: '9876543210',
    email: 'director@apexacademy.in',
    plan: 'standard',
    subscriptionStatus: 'active',
    trialEndsAt,
    overdueGraceDays: 7,
    whatsappDailyLimit: 500,
    whatsappFreeCredits: 100,
    upiId: 'apexacademy@okicici',
    nextReceiptSeq: 1,
    nextStudentSeq: 13
  });

  const [owner, admin, teacher] = await Promise.all([
    UserModel.create({
      instituteId: institute._id,
      name: 'Rajesh Sharma (Director)',
      phone: '9876543210',
      role: 'owner',
      isActive: true
    }),
    UserModel.create({
      instituteId: institute._id,
      name: 'Priya Verma (Front Desk)',
      phone: '9876543211',
      role: 'admin',
      isActive: true
    }),
    UserModel.create({
      instituteId: institute._id,
      name: 'Amit Patel Sir',
      phone: '9876543212',
      role: 'teacher',
      isActive: true
    })
  ]);

  const [batchMaths, batchScience, batchJee] = await Promise.all([
    BatchModel.create({
      instituteId: institute._id,
      name: 'Class 10 Morning Maths',
      subject: 'Mathematics',
      daysOfWeek: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
      startTime: '07:30',
      endTime: '09:00',
      room: 'Room 101',
      teacherId: teacher._id
    }),
    BatchModel.create({
      instituteId: institute._id,
      name: 'Class 10 Evening Science',
      subject: 'Physics & Chemistry',
      daysOfWeek: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
      startTime: '16:30',
      endTime: '18:00',
      room: 'Lab 2',
      teacherId: teacher._id
    }),
    BatchModel.create({
      instituteId: institute._id,
      name: 'Class 12 JEE Foundation',
      subject: 'Physics + Maths',
      daysOfWeek: ['Mon', 'Wed', 'Fri'],
      startTime: '18:15',
      endTime: '20:00',
      room: 'Hall A',
      teacherId: owner._id
    })
  ]);

  const year = now.getUTCFullYear();
  const demoStudents = [
    { name: 'Aarav Gupta', parentName: 'Suresh Gupta', parentPhone: '9811100001', grade: 'Class 10', fee: 2500, optIn: true, batches: [batchMaths._id, batchScience._id], offsetMonths: -2, paidInstallments: 1 },
    { name: 'Ananya Mishra', parentName: 'Ramesh Mishra', parentPhone: '9811100002', grade: 'Class 10', fee: 2500, optIn: true, batches: [batchMaths._id], offsetMonths: -2, paidInstallments: 2 },
    { name: 'Rohan Kulkarni', parentName: 'Prakash Kulkarni', parentPhone: '9811100003', grade: 'Class 10', fee: 2500, optIn: true, batches: [batchMaths._id, batchScience._id], offsetMonths: -2, paidInstallments: 0 },
    { name: 'Sneha Nair', parentName: 'Vinod Nair', parentPhone: '9811100004', grade: 'Class 10', fee: 2500, optIn: true, batches: [batchScience._id], offsetMonths: -1, paidInstallments: 1 },
    { name: 'Kabir Joshi', parentName: 'Deepak Joshi', parentPhone: '9811100005', grade: 'Class 10', fee: 2500, optIn: false, batches: [batchMaths._id], offsetMonths: -1, paidInstallments: 0 },
    { name: 'Diya Agarwal', parentName: 'Manoj Agarwal', parentPhone: '9811100006', grade: 'Class 10', fee: 3000, optIn: true, batches: [batchMaths._id, batchScience._id], offsetMonths: -1, paidInstallments: 1 },
    { name: 'Vivaan Singh', parentName: 'Harsh Singh', parentPhone: '9811100007', grade: 'Class 12', fee: 4500, optIn: true, batches: [batchJee._id], offsetMonths: -2, paidInstallments: 1 },
    { name: 'Ishita Tiwari', parentName: 'Alok Tiwari', parentPhone: '9811100008', grade: 'Class 12', fee: 4500, optIn: true, batches: [batchJee._id], offsetMonths: -1, paidInstallments: 1 },
    { name: 'Arjun Yadav', parentName: 'Mahesh Yadav', parentPhone: '9811100009', grade: 'Class 10', fee: 2500, optIn: true, batches: [batchMaths._id], offsetMonths: 0, paidInstallments: 0 },
    { name: 'Meera Nair', parentName: 'Kiran Nair', parentPhone: '9811100010', grade: 'Class 10', fee: 2500, optIn: true, batches: [batchScience._id], offsetMonths: 0, paidInstallments: 1 },
    { name: 'Aditya Saxena', parentName: 'Vivek Saxena', parentPhone: '9811100011', grade: 'Class 12', fee: 4500, optIn: true, batches: [batchJee._id], offsetMonths: -2, paidInstallments: 0 },
    { name: 'Pooja Verma', parentName: 'Sunil Verma', parentPhone: '9811100012', grade: 'Class 10', fee: 2500, optIn: true, batches: [batchMaths._id, batchScience._id], offsetMonths: -1, paidInstallments: 1 }
  ];

  const createdStudents: Array<{ id: string; name: string; parentPhone: string }> = [];

  for (let i = 0; i < demoStudents.length; i++) {
    const s = demoStudents[i];
    const studentCode = `STU-${year}-${String(i + 1).padStart(4, '0')}`;
    const student = await StudentModel.create({
      instituteId: institute._id,
      studentCode,
      name: s.name,
      parentName: s.parentName,
      parentPhone: s.parentPhone,
      whatsappOptIn: s.optIn,
      whatsappOptInAt: s.optIn ? now : null,
      classGrade: s.grade,
      monthlyFee: s.fee,
      status: 'active',
      admissionDate: addMonthsUtc(today, s.offsetMonths),
      batchIds: s.batches
    });

    createdStudents.push({
      id: student.id,
      name: student.name,
      parentPhone: student.parentPhone
    });

    const planStart = addMonthsUtc(today, s.offsetMonths);
    const installments = 4;
    const feePlan = await FeePlanModel.create({
      instituteId: institute._id,
      studentId: student._id,
      title: `${s.grade} Tuition Plan`,
      totalAmount: s.fee * installments,
      installments,
      frequency: 'monthly',
      startDate: planStart
    });

    const dueDocs = [];
    for (let k = 0; k < installments; k++) {
      const dueDate =
        s.offsetMonths === 0 && k === 0
          ? new Date(today.getTime() + 2 * 24 * 60 * 60 * 1000)
          : addMonthsUtc(planStart, k);
      dueDocs.push({
        instituteId: institute._id,
        feePlanId: feePlan._id,
        studentId: student._id,
        installmentNo: k + 1,
        dueDate,
        amount: s.fee,
        paidAmount: 0,
        status: computeDueStatus(s.fee, 0, dueDate, today)
      });
    }
    await FeeDueModel.insertMany(dueDocs);

    if (s.paidInstallments > 0) {
      await recordPaymentTransaction({
        instituteId: institute.id,
        studentId: student.id,
        amount: s.fee * s.paidInstallments,
        method: i % 2 === 0 ? 'upi' : 'cash',
        reference: i % 2 === 0 ? `UPI-TXN-${1001 + i}` : null,
        collectedBy: admin.id
      });
    }
  }

  const yesterday = new Date(today.getTime() - 24 * 60 * 60 * 1000);
  const mathsStudents = await StudentModel.find({ batchIds: batchMaths._id });
  if (mathsStudents.length > 0) {
    await AttendanceModel.insertMany(
      mathsStudents.map((st, idx) => ({
        instituteId: institute._id,
        batchId: batchMaths._id,
        studentId: st._id,
        date: yesterday,
        status: idx === 2 ? 'absent' : 'present',
        markedBy: teacher._id
      }))
    );
  }

  await MessageModel.insertMany([
    {
      instituteId: institute._id,
      studentId: createdStudents[0].id,
      channel: 'whatsapp',
      template: 'fee_receipt',
      body: `Payment received: Rs 2500 for ${createdStudents[0].name}. Receipt RCPT-000001. Thank you! — Apex Science Academy`,
      recipientPhone: createdStudents[0].parentPhone,
      status: 'read',
      providerMsgId: 'wamid.seed.1',
      cost: 0.45,
      sentAt: yesterday,
      deliveredAt: yesterday,
      readAt: now
    },
    {
      instituteId: institute._id,
      studentId: createdStudents[2].id,
      channel: 'whatsapp',
      template: 'absent_alert',
      body: `Aaj ${createdStudents[2].name} Class 10 Morning Maths mein absent tha. — Apex Science Academy`,
      recipientPhone: createdStudents[2].parentPhone,
      status: 'delivered',
      providerMsgId: 'wamid.seed.2',
      cost: 0.45,
      sentAt: yesterday,
      deliveredAt: yesterday
    }
  ]);

  console.log('[Seed] Seeded Apex Science Academy demo institute in MongoDB (Owner: 9876543210, Admin: 9876543211, Teacher: 9876543212)');
}
