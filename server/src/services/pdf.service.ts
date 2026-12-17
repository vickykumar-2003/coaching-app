import PDFDocument from 'pdfkit';
import { formatInr } from '../shared/constants.js';

export interface ReceiptData {
  receiptNo: string;
  paidAt: Date;
  amount: number;
  method: string;
  reference: string | null;
  institute: {
    name: string;
    address: string | null;
    city: string | null;
    phone: string;
  };
  student: {
    studentCode: string;
    name: string;
    parentName: string | null;
    parentPhone: string;
    classGrade: string | null;
    batches: string[];
  };
  collectorName: string | null;
  allocations: Array<{
    installmentNo: number;
    dueDate: Date;
    allocatedAmount: number;
  }>;
  remainingBalance: number;
}

export async function generateReceiptPdfBuffer(data: ReceiptData): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A5',
      margin: 28,
      info: {
        Title: `Fee Receipt ${data.receiptNo}`,
        Author: data.institute.name
      }
    });

    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const pageWidth = doc.page.width - 56;

    // Header band
    doc.rect(28, 24, pageWidth, 56).fill('#1e3a8a');
    doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(14).text(data.institute.name, 38, 34, {
      width: pageWidth - 20
    });
    doc.font('Helvetica').fontSize(8.5).text(
      [data.institute.address, data.institute.city, `Ph: ${data.institute.phone}`]
        .filter(Boolean)
        .join(' • '),
      38,
      54,
      { width: pageWidth - 20 }
    );

    // Receipt meta bar
    doc.fillColor('#0f172a').font('Helvetica-Bold').fontSize(12).text('FEE RECEIPT', 28, 94);
    doc.font('Helvetica-Bold')
      .fontSize(11)
      .fillColor('#1e3a8a')
      .text(data.receiptNo, 28, 94, { width: pageWidth, align: 'right' });

    const paidDateStr = new Date(data.paidAt).toLocaleDateString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric'
    });
    doc.fillColor('#475569').font('Helvetica').fontSize(9).text(`Date: ${paidDateStr}`, 28, 110, {
      width: pageWidth,
      align: 'right'
    });

    // Divider
    doc.moveTo(28, 126).lineTo(28 + pageWidth, 126).strokeColor('#cbd5e1').lineWidth(1).stroke();

    // Student details box
    let y = 136;
    doc.fillColor('#334155').font('Helvetica-Bold').fontSize(9).text('STUDENT DETAILS', 28, y);
    y += 14;
    const rows: Array<[string, string]> = [
      ['Student ID', data.student.studentCode],
      ['Student Name', data.student.name],
      ['Parent / Guardian', `${data.student.parentName || '-'} (${data.student.parentPhone})`],
      ['Class / Grade', data.student.classGrade || '-'],
      ['Batches', data.student.batches.length > 0 ? data.student.batches.join(', ') : '-']
    ];

    for (const [label, value] of rows) {
      doc.fillColor('#64748b').font('Helvetica').fontSize(9).text(label, 28, y, { width: 110 });
      doc.fillColor('#0f172a').font('Helvetica-Bold').fontSize(9).text(value, 140, y, {
        width: pageWidth - 112
      });
      y += 15;
    }

    y += 6;
    doc.moveTo(28, y).lineTo(28 + pageWidth, y).strokeColor('#cbd5e1').stroke();
    y += 10;

    // Allocations table
    doc.fillColor('#334155').font('Helvetica-Bold').fontSize(9).text('PAYMENT ALLOCATION', 28, y);
    y += 14;
    doc.rect(28, y, pageWidth, 18).fill('#f1f5f9');
    doc.fillColor('#334155').font('Helvetica-Bold').fontSize(8.5);
    doc.text('Installment', 34, y + 5, { width: 110 });
    doc.text('Due Date', 150, y + 5, { width: 100 });
    doc.text('Amount', 250, y + 5, { width: pageWidth - 228, align: 'right' });
    y += 22;

    for (const alloc of data.allocations) {
      const dueStr = new Date(alloc.dueDate).toLocaleDateString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric'
      });
      doc.fillColor('#0f172a').font('Helvetica').fontSize(8.5);
      doc.text(`Installment #${alloc.installmentNo}`, 34, y, { width: 110 });
      doc.text(dueStr, 150, y, { width: 100 });
      doc.text(formatInr(alloc.allocatedAmount), 250, y, {
        width: pageWidth - 228,
        align: 'right'
      });
      y += 15;
    }

    y += 4;
    doc.moveTo(28, y).lineTo(28 + pageWidth, y).strokeColor('#cbd5e1').stroke();
    y += 10;

    // Payment Summary Box
    doc.rect(28, y, pageWidth, 56).fill('#eff6ff');
    doc.fillColor('#1e3a8a').font('Helvetica-Bold').fontSize(11).text('Amount Paid', 38, y + 10);
    doc.fontSize(13).text(formatInr(data.amount), 38, y + 8, {
      width: pageWidth - 20,
      align: 'right'
    });
    doc.fillColor('#334155')
      .font('Helvetica')
      .fontSize(8.5)
      .text(
        `Method: ${data.method.toUpperCase()}${data.reference ? ` • Ref: ${data.reference}` : ''}`,
        38,
        y + 30
      );
    doc.text(`Remaining Balance: ${formatInr(data.remainingBalance)}`, 38, y + 30, {
      width: pageWidth - 20,
      align: 'right'
    });

    y += 74;
    doc.fillColor('#64748b')
      .font('Helvetica')
      .fontSize(8)
      .text(`Collected by: ${data.collectorName || 'Office / Automated'}`, 28, y);
    doc.text('Authorized Signature', 28, y, { width: pageWidth, align: 'right' });

    doc.fillColor('#94a3b8')
      .fontSize(7.5)
      .text('This is a computer-generated fee receipt.', 28, doc.page.height - 40, {
        width: pageWidth,
        align: 'center'
      });

    doc.end();
  });
}
