import { expect, test } from '@jest/globals';

import { greeting } from '@/controllers/greeting';

function at(hour: number, minute = 0) {
  return new Date(2026, 10, 20, hour, minute);
}

test.each([
  ['05:00', at(5), 'Good morning'],
  ['11:59', at(11, 59), 'Good morning'],
  ['12:00', at(12), 'Good afternoon'],
  ['17:59', at(17, 59), 'Good afternoon'],
  ['18:00', at(18), 'Good evening'],
  ['00:00', at(0), 'Good evening'],
  ['04:59', at(4, 59), 'Good evening'],
])('at %s says %s', (_label, time, expected) => {
  expect(greeting(time)).toBe(expected);
});
