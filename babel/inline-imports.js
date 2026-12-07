module.exports = function inlineImports({ types: t }) {
  return {
    name: 'inline-imports',
    visitor: {
      CallExpression(path) {
        const [specifier] = path.node.arguments;
        if (!t.isImport(path.node.callee) || !t.isStringLiteral(specifier)) return;
        const load = t.arrowFunctionExpression([], t.callExpression(t.identifier('require'), [specifier]));
        path.replaceWith(
          t.callExpression(
            t.memberExpression(
              t.callExpression(t.memberExpression(t.identifier('Promise'), t.identifier('resolve')), []),
              t.identifier('then'),
            ),
            [load],
          ),
        );
      },
    },
  };
};
