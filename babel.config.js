module.exports = function (api) {
  const isTest = api.env('test');
  return {
    presets: ['babel-preset-expo'],
    plugins: [
      '@babel/plugin-transform-unicode-sets-regex',
      ...(isTest ? ['@babel/plugin-transform-dynamic-import'] : []),
    ],
    overrides: [
      {
        test: (filename) => /node_modules[\\/]file-type[\\/]/.test(filename ?? ''),
        plugins: ['./babel/reject-runtime-imports'],
      },
      {
        test: (filename) => /node_modules[\\/]music-metadata[\\/]/.test(filename ?? ''),
        plugins: ['./babel/inline-imports'],
      },
    ],
  };
};
