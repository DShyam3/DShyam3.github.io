import { describe, expect, it } from 'vitest';
import type { MockTransaction } from '../../finance-types';
import { likeliestFirst } from './category-order';

const tx = (id: string, amount: number, name: string, category: string): MockTransaction => ({ id, date: '2026-12-10', amount, name, category, isReviewed: true });
const options = ['Home', 'Groceries', 'Fun', 'Income', 'Cashback', 'Friends'].map(name => ({ name }));
const rows = [
  tx('a', 9, 'Corner Shop 12', 'Groceries'), tx('b', 9, 'Corner Shop 14', 'Groceries'), tx('c', 9, 'Otter Tickets', 'Fun'),
  tx('d', -90, 'Acme Payroll', 'Income'), tx('e', 9, 'Corner Shop 15', 'Uncategorised'), tx('f', -9, 'Corner Shop 16', 'Friends'),
];
const order = (text: string, moneyIn = false, guess?: string) => likeliestFirst(options, rows, { text, moneyIn, guess }).map(o => o.name);

describe('likeliestFirst', () => {
  it('puts the guess, then this shop, then what is used most, and keeps the rest in order', () => {
    expect(order('Somewhere New')).toEqual(['Groceries', 'Fun', 'Home', 'Income', 'Cashback', 'Friends']);
    expect(order('OTTER TICKETS 0042')).toEqual(['Fun', 'Groceries', 'Home', 'Income', 'Cashback', 'Friends']);
    expect(order('OTTER TICKETS 0042', false, 'Home')[0]).toBe('Home');
  });
  it('counts money in and money out apart', () => {
    expect(order('Corner Shop', true).slice(0, 2)).toEqual(['Friends', 'Income']);
  });
  it('puts Cashback first for new money-in cashback credits, below explicit guesses and existing shop history, and not for money-out', () => {
    expect(order('Cashback Reward', true)[0]).toBe('Cashback');
    expect(order('From Rewards', true)[0]).toBe('Cashback');
    expect(order('Cashback', false)[0]).toBe('Groceries');
    expect(order('Cashback Reward', true, 'Income')[0]).toBe('Income');
    const filedBefore = [...rows, tx('g', -5, 'Cashback Reward', 'Income')];
    expect(likeliestFirst(options, filedBefore, { text: 'Cashback Reward', moneyIn: true }).map(o => o.name).slice(0, 2)).toEqual(['Income', 'Cashback']);
  });
});
