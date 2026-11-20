const { expect, test } = require('@jest/globals');
const { transformSync } = require('@babel/core');

const plugin = require('./reject-runtime-imports');

function transform(code) {
  return transformSync(code, { babelrc: false, configFile: false, plugins: [plugin] }).code;
}

test('replaces an import() with a variable specifier by a rejected promise', () => {
  const output = transform('const load = (name) => import(name);');
  expect(output).not.toContain('import(');
  expect(output).toContain('Promise.reject(new Error("Runtime imports are not available in the app"))');
});

test('keeps an import() with a literal specifier', () => {
  expect(transform("import('./parser');")).toContain("import('./parser')");
});
