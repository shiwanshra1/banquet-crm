// One flat ESLint config for the whole monorepo (run from the root with `pnpm lint`).
// Kept non-type-aware so it stays fast; `pnpm typecheck` covers types.
// Apps add their own framework rules (React, Next) here when they are created.
import js from '@eslint/js';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: [
      '**/node_modules/**',
      '**/dist/**',
      '**/out/**',
      '**/.next/**',
      '**/.expo/**',
      '**/.wrangler/**',
      '**/android/**',
      '**/ios/**',
      '**/coverage/**',
      '**/*.d.ts',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'module',
      globals: { ...globals.node },
    },
    rules: {
      // AGENTS.md: no `any` without a comment saying why (use an eslint-disable line with the reason).
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrorsIgnorePattern: '^_' },
      ],
      '@typescript-eslint/consistent-type-imports': 'error',
      eqeqeq: ['error', 'always'],
      'no-console': ['warn', { allow: ['warn', 'error'] }],
    },
  },
  {
    // Node scripts and config files may log.
    files: ['**/scripts/**', '**/*.config.{js,mjs,cjs,ts}'],
    rules: { 'no-console': 'off' },
  },
);
