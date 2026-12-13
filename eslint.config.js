import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import reactHooks from 'eslint-plugin-react-hooks';

export default tseslint.config(
  { ignores: ['dist', 'node_modules'] },
  {
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    files: [
      'src/addons/sticker-cutout/**/*.{ts,tsx}',
      'src/features/adjustment/**/*.{ts,tsx}',
      'src/features/hub/**/*.{ts,tsx}',
      'src/features/profile/**/*.{ts,tsx}',
      'src/features/video/**/*.{ts,tsx}',
      'src/features/audio/**/*.{ts,tsx}',
      'src/features/slides/**/*.{ts,tsx}',
      'src/platform/**/*.{ts,tsx}',
    ],
    languageOptions: {
      ecmaVersion: 2022,
    },
    plugins: {
      'react-hooks': reactHooks,
    },
    rules: {
      ...reactHooks.configs.recommended.rules,
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/ban-ts-comment': 'error',
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
    },
  },
);
