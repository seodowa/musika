module.exports = function rejectRuntimeImports({ types: t }) {
  return {
    name: 'reject-runtime-imports',
    visitor: {
      CallExpression(path) {
        const [specifier] = path.node.arguments;
        if (!t.isImport(path.node.callee) || t.isStringLiteral(specifier)) return;
        path.replaceWith(
          t.callExpression(t.memberExpression(t.identifier('Promise'), t.identifier('reject')), [
            t.newExpression(t.identifier('Error'), [
              t.stringLiteral('Runtime imports are not available in the app'),
            ]),
          ]),
        );
      },
    },
  };
};
