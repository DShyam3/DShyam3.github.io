import { describe, expect, it } from 'vitest';
import { cookSteps, stepTimers } from './cook-steps';

const times = (text: string) => stepTimers(text).map((timer) => timer.seconds);

describe('cookSteps', () => {
  it('takes numbered lines as steps and other lines as headings', () => {
    expect(cookSteps('For the pastry\n1. Rub in.\n\n2) Chill\nFor the filling\n3. Whisk.')).toEqual([
      { text: 'Rub in.', heading: 'For the pastry' },
      { text: 'Chill', heading: 'For the pastry' },
      { text: 'Whisk.', heading: 'For the filling' },
    ]);
  });
  it('takes every line when none is numbered', () => {
    expect(cookSteps('Boil water\n1.5 litres is enough')).toEqual([
      { text: 'Boil water', heading: null },
      { text: '1.5 litres is enough', heading: null },
    ]);
    expect(cookSteps(null)).toEqual([]);
    expect(cookSteps(' \n ')).toEqual([]);
  });
  it('keeps a wrapped sentence with its step', () => {
    expect(cookSteps('1. Fry the onion\nuntil soft.\nThen leave it on a low heat while you get on with everything else')).toEqual([
      { text: 'Fry the onion until soft. Then leave it on a low heat while you get on with everything else', heading: null },
    ]);
  });
  it('loses no heading', () => {
    expect(cookSteps('Read this first.\nFor the base\n1. Mix\nEnjoy')).toEqual([
      { text: 'Mix Enjoy', heading: 'Read this first. · For the base' },
    ]);
  });
});

describe('stepTimers', () => {
  it.each([
    ['15 minutes', 900],
    ['15 mins', 900],
    ['1 hour', 3600],
    ['1 hr 30 min', 5400],
    ['1 hour and 30 minutes', 5400],
    ['1½ hours', 5400],
    ['1 1/2 hours', 5400],
    ['1.5 hours', 5400],
    ['1/2 hour', 1800],
    ['10-12 minutes', 600],
    ['10 to 12 minutes', 600],
    ['10–12 mins', 600],
    ['30 seconds', 30],
    ['1 minute', 60],
  ])('reads %s', (written, seconds) => {
    expect(times(`Simmer for ${written}, stirring.`)).toEqual([seconds]);
  });

  it('labels them', () => {
    expect(stepTimers('Roast 1 hour 5 minutes, rest 30 secs').map((timer) => timer.label)).toEqual(['1 hr 5 min', '30 sec']);
  });

  it('leaves temperatures, weights and descriptions alone', () => {
    expect(times('Heat to 180C, 350F or gas mark 4. Add 200g flour and 2 m of string.')).toEqual([]);
    expect(times('Use a 5 minute steak.')).toEqual([]);
    expect(times('Bake at 180C for 20 minutes.')).toEqual([1200]);
  });

  it('drops repeats, zero and over a day, and stops at four', () => {
    expect(times('0 minutes, 25 hours, 2 mins, 2 minutes')).toEqual([120]);
    expect(times('1 min, then 2 mins, 3 mins, 4 mins, 5 mins')).toEqual([60, 120, 180, 240]);
    expect(times('1'.repeat(2000))).toEqual([]);
  });
});

describe('recipes as pages write them', () => {
  const texts = (method: string) => cookSteps(method).map((step) => [step.heading, step.text]);
  const seconds = (text: string) => stepTimers(text).map((timer) => timer.seconds);

  it('keeps a step whose number has a line of its own', () => {
    expect(texts('1.\nMix the flour\n2.\nAdd the eggs\n3.\nBake')).toEqual([[null, 'Mix the flour'], [null, 'Add the eggs'], [null, 'Bake']]);
  });

  it('leaves the rest of a step with it, and a heading over the next', () => {
    expect(texts('1. Make the sauce:\n- 2 tbsp soy\n2. Fry the onion\nuntil golden\nFor the top\n3. Bake'))
      .toEqual([[null, 'Make the sauce:\n- 2 tbsp soy'], [null, 'Fry the onion until golden'], ['For the top', 'Bake']]);
  });

  it('reads fractions, ranges and short units', () => {
    expect(seconds('Bake for 1 1⁄2 hours')).toEqual([5400]);
    expect(seconds('Rest 2 and 1/2 hours')).toEqual([9000]);
    expect(seconds('Cook 15/20 minutes')).toEqual([900]);
    expect(seconds('Fry 5‑6 minutes')).toEqual([300]);
    expect(seconds('Roast 1h 30m')).toEqual([5400]);
    expect(seconds('Use 30 m of string')).toEqual([]);
  });
});
