import js from '@eslint/js';
import ts from '@typescript-eslint/eslint-plugin';
import parser from '@typescript-eslint/parser';

export default [{
  files: ['ui/**/*.{ts,tsx}'],
  languageOptions: { parser },
  plugins: { '@typescript-eslint': ts },
  rules: {
    ...js.configs.recommended.rules,
    ...ts.configs['eslint-recommended'].overrides[0].rules,
    ...ts.configs.recommended.rules,
  },
}];
