import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { closeRecord, openRecord, recordAddress, recordIn } from './record-address';

const at = (address: string, usr?: object) =>
  vi.stubGlobal('window', { location: { search: address.slice(address.indexOf('?')) }, history: { state: { usr } } });
const navigate = vi.fn();

describe('one record, one address', () => {
  beforeEach(() => navigate.mockReset());
  afterAll(() => vi.unstubAllGlobals());

  it('reads back the record it names', () => {
    const address = recordAddress('/books', 'a&b');
    expect(recordIn(address.slice(address.indexOf('?')))).toBe('a&b');
    expect(recordIn('?category=reading')).toBeNull();
  });

  it('opens with a Back step and keeps the filters', () => {
    at('/books?category=reading');
    openRecord(navigate, 'one');
    expect(navigate).toHaveBeenCalledWith({ search: 'category=reading&open=one' }, { replace: false, state: { recordEntry: true } });
  });

  it('goes from one record to the next without another step', () => {
    at('/books?open=one', { recordEntry: true });
    openRecord(navigate, 'one');
    expect(navigate).not.toHaveBeenCalled();
    openRecord(navigate, 'two');
    expect(navigate).toHaveBeenCalledWith({ search: 'open=two' }, { replace: true, state: { recordEntry: true } });
  });

  it('closes one opened here by stepping back', () => {
    at('/books?open=one', { recordEntry: true });
    closeRecord(navigate, 'one');
    expect(navigate).toHaveBeenCalledWith(-1);
  });

  it('closes one a link opened onto its list, not out of the app', () => {
    at('/books?category=reading&open=one');
    closeRecord(navigate, 'one');
    expect(navigate).toHaveBeenCalledWith({ search: 'category=reading' }, { replace: true, state: {} });
  });

  it('leaves the address alone once another record has it', () => {
    at('/books?open=two', { recordEntry: true });
    closeRecord(navigate, 'one');
    expect(navigate).not.toHaveBeenCalled();
  });
});
