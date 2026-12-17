import { describe, expect, it } from 'vitest';
import {
  computeDueStatus,
  generateInstallmentSchedule,
  isDueSoonEligible,
  isOverdueReminderEligible,
  toUtcDateOnly
} from '../services/fee.service.js';

describe('Fee Engine Unit Tests (100% money math verification)', () => {
  it('splits uneven totals across installments without losing a single rupee', () => {
    const schedule = generateInstallmentSchedule(10000, 3, 'monthly', '2026-01-31');
    expect(schedule).toHaveLength(3);
    const sum = schedule.reduce((s, x) => s + x.amount, 0);
    expect(sum).toBe(10000);
    expect(schedule.map((x) => x.amount)).toEqual([3334, 3333, 3333]);
    // End-of-month clamping: Jan 31 -> Feb 28 -> Mar 31
    expect(schedule[0].dueDate.toISOString().slice(0, 10)).toBe('2026-01-31');
    expect(schedule[1].dueDate.toISOString().slice(0, 10)).toBe('2026-02-28');
    expect(schedule[2].dueDate.toISOString().slice(0, 10)).toBe('2026-03-31');
  });

  it('generates 12 monthly installments and quarterly intervals accurately', () => {
    const monthly = generateInstallmentSchedule(24000, 12, 'monthly', '2026-04-01');
    expect(monthly).toHaveLength(12);
    expect(monthly.reduce((s, x) => s + x.amount, 0)).toBe(24000);
    expect(monthly[11].dueDate.toISOString().slice(0, 10)).toBe('2027-03-01');

    const quarterly = generateInstallmentSchedule(20000, 4, 'quarterly', '2026-01-01');
    expect(quarterly.map((q) => q.dueDate.toISOString().slice(0, 10))).toEqual([
      '2026-01-01',
      '2026-04-01',
      '2026-07-01',
      '2026-10-01'
    ]);

    const oneTime = generateInstallmentSchedule(5500, 5, 'one_time', '2026-05-10');
    expect(oneTime).toHaveLength(1);
    expect(oneTime[0].amount).toBe(5500);
  });

  it('computes due status and reminder eligibility correctly', () => {
    const today = toUtcDateOnly('2026-06-15');
    expect(computeDueStatus(2000, 0, toUtcDateOnly('2026-06-20'), today)).toBe('pending');
    expect(computeDueStatus(2000, 500, toUtcDateOnly('2026-06-20'), today)).toBe('partial');
    expect(computeDueStatus(2000, 2000, toUtcDateOnly('2026-06-10'), today)).toBe('paid');
    expect(computeDueStatus(2000, 0, toUtcDateOnly('2026-06-10'), today)).toBe('overdue');

    // 3 days before due date -> eligible once
    expect(
      isDueSoonEligible(
        { amount: 2000, paidAmount: 0, dueDate: toUtcDateOnly('2026-06-18'), lastReminderAt: null },
        today
      )
    ).toBe(true);
    expect(
      isDueSoonEligible(
        {
          amount: 2000,
          paidAmount: 0,
          dueDate: toUtcDateOnly('2026-06-18'),
          lastReminderAt: toUtcDateOnly('2026-06-15')
        },
        today
      )
    ).toBe(false);

    // Overdue >= 7 days -> weekly reminders, not daily
    expect(
      isOverdueReminderEligible(
        { amount: 2000, paidAmount: 0, dueDate: toUtcDateOnly('2026-06-01'), lastReminderAt: null },
        7,
        today
      )
    ).toBe(true);
    expect(
      isOverdueReminderEligible(
        {
          amount: 2000,
          paidAmount: 0,
          dueDate: toUtcDateOnly('2026-06-01'),
          lastReminderAt: toUtcDateOnly('2026-06-13')
        },
        7,
        today
      )
    ).toBe(false);
    expect(
      isOverdueReminderEligible(
        {
          amount: 2000,
          paidAmount: 0,
          dueDate: toUtcDateOnly('2026-06-01'),
          lastReminderAt: toUtcDateOnly('2026-06-08')
        },
        7,
        today
      )
    ).toBe(true);
  });

  it('reconciles ledger invariant across 100 random institutes (Section 12 #52)', () => {
    for (let inst = 0; inst < 100; inst++) {
      const totalAmount = 1000 + Math.floor(Math.random() * 50000);
      const installments = 1 + Math.floor(Math.random() * 12);
      const schedule = generateInstallmentSchedule(totalAmount, installments, 'monthly', '2026-01-01');
      const dues = schedule.map((s) => ({ ...s, paidAmount: 0 }));

      // Random payments <= totalAmount
      let paidSoFar = 0;
      const paymentTotal = Math.floor(Math.random() * (totalAmount + 1));
      let rem = paymentTotal;
      for (const d of dues) {
        if (rem <= 0) break;
        const alloc = Math.min(rem, d.amount - d.paidAmount);
        d.paidAmount += alloc;
        rem -= alloc;
        paidSoFar += alloc;
      }

      const planSum = dues.reduce((s, d) => s + d.amount, 0);
      const paidDues = dues.filter((d) => d.paidAmount === d.amount).reduce((s, d) => s + d.paidAmount, 0);
      const partialPaid = dues
        .filter((d) => d.paidAmount > 0 && d.paidAmount < d.amount)
        .reduce((s, d) => s + d.paidAmount, 0);
      const partialRemaining = dues
        .filter((d) => d.paidAmount > 0 && d.paidAmount < d.amount)
        .reduce((s, d) => s + (d.amount - d.paidAmount), 0);
      const pending = dues.filter((d) => d.paidAmount === 0).reduce((s, d) => s + d.amount, 0);

      expect(planSum).toBe(totalAmount);
      expect(paidSoFar).toBe(paymentTotal);
      expect(paidDues + partialPaid + partialRemaining + pending).toBe(totalAmount);
    }
  });
});
