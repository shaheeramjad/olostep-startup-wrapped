import js from '@eslint/js';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  { ignores: ['node_modules', 'coverage', '.next', 'runs'] },
  js.configs.recommended,
  ...tseslint.configs.strict,
  {
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/consistent-type-imports': 'error',
      // All Olostep HTTP goes through lib/olostep/client.ts (house rule). The client and
      // the recording wrapper receive fetch by injection; nothing else may call it.
      'no-restricted-globals': [
        'error',
        { name: 'fetch', message: 'Call Olostep through lib/olostep/client.ts, not fetch().' },
      ],
    },
  },
  {
    files: ['lib/olostep/client.ts', 'scripts/**/*.ts', 'tests/**/*.ts'],
    rules: { 'no-restricted-globals': 'off' },
  },
);
