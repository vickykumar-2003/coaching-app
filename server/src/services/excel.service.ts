import ExcelJS from 'exceljs';

export interface DuesExportRow {
  studentCode: string;
  studentName: string;
  parentName: string;
  parentPhone: string;
  batches: string;
  totalFees: number;
  paidAmount: number;
  pendingAmount: number;
  overdueAmount: number;
  nextDueDate: string;
  status: string;
}

export interface CollectionExportRow {
  receiptNo: string;
  paidAt: string;
  studentCode: string;
  studentName: string;
  method: string;
  reference: string;
  amount: number;
  collectedBy: string;
}

function styleHeaderRow(row: ExcelJS.Row) {
  row.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  row.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FF1E3A8A' }
  };
  row.alignment = { vertical: 'middle' };
  row.height = 24;
}

export async function generateDuesExcelBuffer(
  instituteName: string,
  rows: DuesExportRow[]
): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = instituteName;
  workbook.created = new Date();

  const sheet = workbook.addWorksheet('Student Dues Report');
  sheet.columns = [
    { header: 'Student ID', key: 'studentCode', width: 16 },
    { header: 'Student Name', key: 'studentName', width: 24 },
    { header: 'Parent Name', key: 'parentName', width: 22 },
    { header: 'Parent Phone', key: 'parentPhone', width: 16 },
    { header: 'Batches', key: 'batches', width: 26 },
    { header: 'Total Fees (INR)', key: 'totalFees', width: 16 },
    { header: 'Paid (INR)', key: 'paidAmount', width: 14 },
    { header: 'Pending (INR)', key: 'pendingAmount', width: 15 },
    { header: 'Overdue (INR)', key: 'overdueAmount', width: 15 },
    { header: 'Next Due Date', key: 'nextDueDate', width: 15 },
    { header: 'Status', key: 'status', width: 14 }
  ];

  styleHeaderRow(sheet.getRow(1));
  for (const row of rows) {
    sheet.addRow(row);
  }

  const totalRow = sheet.addRow({
    studentCode: 'TOTAL',
    studentName: `${rows.length} Students`,
    totalFees: rows.reduce((s, r) => s + r.totalFees, 0),
    paidAmount: rows.reduce((s, r) => s + r.paidAmount, 0),
    pendingAmount: rows.reduce((s, r) => s + r.pendingAmount, 0),
    overdueAmount: rows.reduce((s, r) => s + r.overdueAmount, 0)
  });
  totalRow.font = { bold: true };

  const buf = await workbook.xlsx.writeBuffer();
  return Buffer.from(buf);
}

export async function generateCollectionExcelBuffer(
  instituteName: string,
  rows: CollectionExportRow[]
): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = instituteName;
  workbook.created = new Date();

  const sheet = workbook.addWorksheet('Fee Collection Report');
  sheet.columns = [
    { header: 'Receipt No', key: 'receiptNo', width: 16 },
    { header: 'Date', key: 'paidAt', width: 20 },
    { header: 'Student ID', key: 'studentCode', width: 16 },
    { header: 'Student Name', key: 'studentName', width: 24 },
    { header: 'Method', key: 'method', width: 12 },
    { header: 'Reference', key: 'reference', width: 22 },
    { header: 'Amount (INR)', key: 'amount', width: 16 },
    { header: 'Collected By', key: 'collectedBy', width: 20 }
  ];

  styleHeaderRow(sheet.getRow(1));
  for (const row of rows) {
    sheet.addRow(row);
  }

  const totalRow = sheet.addRow({
    receiptNo: 'TOTAL',
    studentName: `${rows.length} Receipts`,
    amount: rows.reduce((s, r) => s + r.amount, 0)
  });
  totalRow.font = { bold: true };

  const buf = await workbook.xlsx.writeBuffer();
  return Buffer.from(buf);
}

export async function generateAttendanceExcelBuffer(
  instituteName: string,
  batchName: string,
  monthLabel: string,
  dates: string[],
  studentRows: Array<{
    studentCode: string;
    studentName: string;
    statuses: Record<string, string>;
    presentCount: number;
    totalMarked: number;
  }>
): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = instituteName;
  const sheet = workbook.addWorksheet(`${batchName} (${monthLabel})`.slice(0, 31));

  const columns: Partial<ExcelJS.Column>[] = [
    { header: 'Student ID', key: 'studentCode', width: 16 },
    { header: 'Student Name', key: 'studentName', width: 24 },
    ...dates.map((d) => ({ header: d.slice(8), key: d, width: 6 })),
    { header: 'Present', key: 'presentCount', width: 10 },
    { header: 'Total', key: 'totalMarked', width: 10 },
    { header: '%', key: 'pct', width: 10 }
  ];
  sheet.columns = columns;
  styleHeaderRow(sheet.getRow(1));

  for (const sr of studentRows) {
    const pct = sr.totalMarked > 0 ? Math.round((sr.presentCount / sr.totalMarked) * 100) : 0;
    const rowObj: Record<string, string | number> = {
      studentCode: sr.studentCode,
      studentName: sr.studentName,
      presentCount: sr.presentCount,
      totalMarked: sr.totalMarked,
      pct: `${pct}%`
    };
    for (const d of dates) {
      const st = sr.statuses[d];
      rowObj[d] = st ? st[0].toUpperCase() : '-';
    }
    sheet.addRow(rowObj);
  }

  const buf = await workbook.xlsx.writeBuffer();
  return Buffer.from(buf);
}
