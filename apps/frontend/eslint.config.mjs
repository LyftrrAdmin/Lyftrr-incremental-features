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
              message: "Direct Clerk SDK imports are not allowed outside libs/auth. Use @lyftrr/auth instead.",
            },
          ],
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
    "next-env.d.ts",
  ]),
  ...customRules,
]);
