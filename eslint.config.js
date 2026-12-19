module.exports = [{
  files: ['**/*.{js,ts,tsx}'],
  languageOptions: {parser: require('@typescript-eslint/parser')},
  rules: {
    'no-dupe-keys': 'error',
    'no-duplicate-case': 'error',
    'no-unreachable': 'error',
    'no-constant-condition': 'error',
    'no-empty': 'error',
    'eqeqeq': 'error',
    'use-isnan': 'error',
    'no-unsafe-finally': 'error',
    'no-loss-of-precision': 'error',
  },
}];
