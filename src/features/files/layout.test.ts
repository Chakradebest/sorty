import { describe, expect, it } from 'vitest';
import { groupLabel, periodsOf } from './groups';
import { layOut, type Section } from './layout';

const section = (key: string, count: number, more: Partial<Section> = {}): Section => ({
  key,
  kind: 'file',
  label: key,
  count,
  bytes: 0,
  ...more,
});
const describeRows = (sections: Section[], closed: string[] = []) => {
  const layout = layOut(sections, new Set(closed));
  return Array.from({ length: layout.count }, (_, row) => {
    const shown = layout.at(row);
    return shown?.kind === 'header' ? shown.section.key : `${shown?.kind} ${shown?.index}`;
  });
};

describe('the rows of a list', () => {
  const folders = section('Folders', 2, { kind: 'folder' });

  it('puts folders above files, and counts each on its own', () => {
    expect(describeRows([folders, section('a', 1), section('b', 2)])).toEqual([
      ...['Folders', 'folder 0', 'folder 1'],
      ...['a', 'file 0'],
      ...['b', 'file 1', 'file 2'],
    ]);
  });

  it('keeps the places of files when a group is closed', () => {
    expect(describeRows([folders, section('a', 1), section('b', 2)], ['a', 'Folders'])).toEqual([
      ...['Folders', 'a', 'b', 'file 1', 'file 2'],
    ]);
  });

  it('needs no header for a plain list, and nothing for an empty one', () => {
    expect(describeRows([section('all', 2, { label: null })])).toEqual(['file 0', 'file 1']);
    expect(describeRows([section('all', 0, { label: null })])).toEqual([]);
    expect(layOut([], new Set()).at(0)).toBeUndefined();
  });
});

describe('periods', () => {
  const names = (date: Date) => periodsOf(date).map(({ label }) => label);

  it('leaves out those that a shorter one covers', () => {
    // A Thursday in the middle of a month.
    expect(names(new Date(2026, 11, 17))).toEqual([
      ...['Today', 'Yesterday', 'Earlier this week', 'Last week', 'Earlier this month'],
      ...['Last month', 'Earlier this year', 'Last year'],
    ]);
    // Monday, the first of June.
    expect(names(new Date(2026, 5, 1))).toEqual([
      ...['Today', 'Yesterday', 'Last week', 'Last month', 'Earlier this year', 'Last year'],
    ]);
    expect(names(new Date(2027, 0, 1))[0]).toBe('Today');
  });

  it('always goes back in time', () => {
    for (let day = 0; day < 800; day++) {
      const starts = periodsOf(new Date(2026, 0, 1 + day, 13)).map(({ start }) => start);
      expect(starts).toEqual([...new Set(starts)].sort((a, b) => b - a));
    }
  });

  it('calls everything before them older', () => {
    const periods = periodsOf(new Date(2026, 11, 17));
    const label = (key: number) =>
      groupLabel('date', { key: String(key), folder: null }, { periods, here: '' });
    expect([label(0), label(periods.length)]).toEqual(['Today', 'Older']);
  });
});
