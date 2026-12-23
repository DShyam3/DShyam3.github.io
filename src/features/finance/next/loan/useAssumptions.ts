import { useState } from 'react';
import { STUDENT_LOAN_LATER_ASSUMPTIONS, type StudentLoanAssumptions } from '@/lib/finance';
import { numberOr } from './loan-model';

export type AssumptionKey = Exclude<keyof StudentLoanAssumptions, 'thresholdGrowth'> | 'payRises' | 'lag';

const d = STUDENT_LOAN_LATER_ASSUMPTIONS;
const DEFAULTS: Record<AssumptionKey, string> = {
  rpi: String(d.rpi),
  rateCap: String(d.rateCap),
  baseRate: String(d.baseRate),
  upperInterestThreshold: String(d.upperInterestThreshold),
  inflation: String(d.inflation),
  payRises: '3',
  // How long after a tax year ends SLC adds its income-linked interest. It
  // waits on HMRC, so this is a guess: change it once you see yours land.
  lag: '6',
};

/** What the projection cannot know, as typed. Shared by your loan and the simulator; never saved. */
export function useAssumptions() {
  const [text, setText] = useState(DEFAULTS);
  const assumptions: StudentLoanAssumptions = {
    rpi: numberOr(text.rpi),
    rateCap: numberOr(text.rateCap),
    baseRate: numberOr(text.baseRate),
    upperInterestThreshold: numberOr(text.upperInterestThreshold),
    inflation: numberOr(text.inflation),
    // By law thresholds rise with RPI, so this is not a guess of its own.
    thresholdGrowth: numberOr(text.rpi),
  };
  return {
    text,
    set: (key: AssumptionKey, value: string) => setText(t => ({ ...t, [key]: value })),
    reset: () => setText(DEFAULTS),
    assumptions,
    payRises: numberOr(text.payRises),
    slcTiming: { confirmationLagMonths: Math.min(11, Math.max(0, Math.round(numberOr(text.lag, 6)))) },
  };
}

export type Assumptions = ReturnType<typeof useAssumptions>;
