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
];

module.exports = {
  preset: 'jest-expo',
  transformIgnorePatterns: [
    `/node_modules/(?!(.pnpm|react-native|@react-native|@react-native-community|expo|@expo|${esmPackages.join('|')}))`,
  ],
  moduleNameMapper: {
    '^music-metadata$': '<rootDir>/node_modules/music-metadata/lib/core.js',
  },
};
