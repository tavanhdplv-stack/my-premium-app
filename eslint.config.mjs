import { defineConfig, globalIgnores } from 'eslint/config';
import nextVitals from 'eslint-config-next/core-web-vitals';
import nextTs from 'eslint-config-next/typescript';

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    rules: {
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'warn',
      '@typescript-eslint/no-explicit-any': 'warn',
      'react/no-unescaped-entities': 'warn',
      'react-hooks/set-state-in-effect': 'warn',
      'react-hooks/purity': 'warn',
      'react-hooks/immutability': 'warn',
      'react-hooks/refs': 'warn',
      'react-hooks/static-components': 'warn',
      'react-hooks/preserve-manual-memoization': 'warn',
    },
  },
  globalIgnores([
    '.next/**',
    '.firebase/**',
    'out/**',
    'out-admin/**',
    'out-storefront/**',
    'out-contact/**',
    'build/**',
    'next-env.d.ts',
    'supabase/functions/**',
    'cloudflare/**',
    'scripts/**',
    'public/**',
    'prepare_storefront.js',
    '*.js',
    'docs/**',
    'platform-tools/**',
    'python_workspace/**',
  ]),
]);

export default eslintConfig;
