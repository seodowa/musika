import { expect, test } from '@jest/globals';
import { transformSync, type TransformCaller } from '@babel/core';

function bundle(filename: string) {
  return transformSync("export const load = async () => (await import('./MpegParser.js')).MpegParser;", {
    filename,
    envName: 'production',
    caller: { name: 'metro', platform: 'android' } as TransformCaller,
  })?.code;
}

test('music-metadata parser imports become requires, so release builds bundle them', () => {
  const code = bundle('node_modules/music-metadata/lib/mpeg/MpegLoader.js');

  expect(code).toContain("require('./MpegParser.js')");
  expect(code).not.toMatch(/\bimport\(/);
});

test('imports outside music-metadata are left alone', () => {
  expect(bundle('src/models/example.ts')).toMatch(/\bimport\(/);
});
