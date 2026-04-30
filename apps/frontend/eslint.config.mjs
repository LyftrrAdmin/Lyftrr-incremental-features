import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const customRules = [
  {
    files: ['**/*.ts', '**/*.tsx'],
    ignores: ['**/config.ts', '**/node_modules/**', '**/.next/**'],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector: "MemberExpression[object.name='process'][property.name='env']",
          message: "Access process.env only via config.ts — import { config } from '@/config' instead.",
        },
        {
          selector: "JSXAttribute[name.name='className'] Literal[value=/^.*#[0-9a-fA-F]{3,6}/]",
          message: "Use Tailwind design token classes instead of raw hex values in className.",
        },
      ],
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['@clerk/*'],
              message:
                "Direct Clerk SDK imports are not allowed here. Use @/lib/clerk-react (or @lyftrr/auth on the server) instead.",
            },
          ],
        },
      ],
    },
  },
  // Single gateway file for @clerk/nextjs in the app (must stay out of CommonJS libs/auth for Next build).
  {
    files: ['src/lib/clerk-react.ts'],
    rules: {
      'no-restricted-imports': 'off',
    },
  },
  // Vitest primes env before modules load; cannot use config.ts for defaults here.
  {
    files: ['src/test-setup.ts'],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector: "JSXAttribute[name.name='className'] Literal[value=/^.*#[0-9a-fA-F]{3,6}/]",
          message: "Use Tailwind design token classes instead of raw hex values in className.",
        },
      ],
    },
  },
];

export default defineConfig([
  ...nextVitals,
  ...nextTs,
  globalIgnores([
    ".next/**",
    "out/**",
    "build/**",
    "coverage/**",
    "next-env.d.ts",
  ]),
  ...customRules,
]);
