const esmPackages = [
  'music-metadata',
  'strtok3',
  'token-types',
  'file-type',
  'uint8array-extras',
  '@borewit',
  '@tokenizer',
  'media-typer',
  'content-type',
  'win-guid',
  'standard-navigation',
  '@shopify/flash-list',
];

module.exports = {
  preset: 'jest-expo',
  setupFiles: ['<rootDir>/jest/setup.js'],
  transformIgnorePatterns: [
    `/node_modules/(?!(.pnpm|react-native|@react-native|@react-native-community|expo|@expo|${esmPackages.join('|')}))`,
  ],
  moduleNameMapper: {
    '\\.css$': '<rootDir>/jest/empty-module.js',
    '^music-metadata$': '<rootDir>/node_modules/music-metadata/lib/core.js',
  },
};
