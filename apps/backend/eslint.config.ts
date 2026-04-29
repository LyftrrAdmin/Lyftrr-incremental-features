import type { Linter } from 'eslint';

const config: Linter.Config[] = [
  {
    files: ['**/*.ts'],
    ignores: ['**/config.ts', '**/node_modules/**', '**/dist/**'],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector: "MemberExpression[object.name='process'][property.name='env']",
          message: "Access process.env only via config.ts — import { config } from './config' instead.",
        },
      ],
    },
  },
  {
    files: ['**/*.ts'],
    ignores: ['libs/auth/**', '**/node_modules/**', '**/dist/**'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['@clerk/*'],
              message: "Direct Clerk SDK imports are not allowed outside libs/auth. Use @lyftrr/auth instead.",
            },
          ],
        },
      ],
    },
  },
];

export default config;
