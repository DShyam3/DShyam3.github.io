/**
 * Pure finance domain logic: no React, no Supabase, no DOM.
 *
 * This boundary is location-independent by design (docs/finance/PLAN.md 7.I) — the
 * same modules run in the browser today and in a server process if the site
 * ever moves off GitHub Pages. Nothing here may import from `features/`.
 */

export * from './account-spend';
export * from './alerts';
export * from './ask-money';
export * from './budget-drift';
export * from './category-rules';
export * from './cash-flow';
export * from './change-summary';
export * from './credit';
export * from './dates';
export * from './debt';
export * from './history';
export * from './holidays';
export * from './insights';
export * from './investment-import';
export * from './investment-merge';
export * from './llm';
export * from './merchant';
export * from './merchant-category';
export * from './merchant-directory';
export * from './payee-mark';
export * from './net-worth';
export * from './net-worth-history';
export * from './pacing';
export * from './pay-received';
export * from './payday';
export * from './payslip';
export * from './payslip-parse';
export * from './payslip-reconciliation';
export * from './payslip-reimbursement';
export * from './retirement';
export * from './review';
export * from './scenario';
export * from './statement-import';
export * from './student-loan';
export * from './student-loan-check';
export * from './subscription-lifecycle';
export * from './tax-code';
export * from './tools';
export * from './transfers';
export * from './tx-classifier';
export * from './tx-fixes';
export * from './tx-netting';
export * from './uk-tax-calculator';
