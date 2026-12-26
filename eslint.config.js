import js from '@eslint/js';
import { defineConfig, globalIgnores } from 'eslint/config';
import globals from 'globals';
import tseslint from 'typescript-eslint';

const coreMessage = 'src/core is pure: it may only import from src/core.';

const packageImport = { regex: '^[^.]', message: coreMessage };
const importAbove = (levels) => ({ regex: `(\\.\\./){${levels}}`, message: coreMessage });

// Mixing the two builds would bundle three twice and break its instance checks.
const plainThreeImport = {
  regex: '^three($|/(?!webgpu$|tsl$))',
  message: 'Import from three/webgpu or three/tsl.',
};
const interfaceImport = {
  regex: '(^|/)(ui|game|lab|worker)(/|$)',
  message: 'src/render only draws. It may not depend on the interface or the game rules.',
};
const gameMessage = 'src/game holds the rules. It may only import from src/game and src/core.';
const gameImports = [
  { regex: '^[^.]', message: gameMessage },
  { regex: '(^|/)(ui|render|lab|styles|worker)(/|$)', message: gameMessage },
];
const viewImport = {
  regex: '^three($|/)|^\\.\\.?/(.*/)?(core|render|lab|worker)(/|$)',
  message: 'src/ui only shows the game. It may only import from src/ui, src/game and src/styles.',
};

const soundImport = {
  regex: '^[^.]|(^|/)(ui|game|render|lab|styles|worker)(/|$)',
  message: 'src/sound only makes sounds. It may only import from src/sound and src/core.',
};

const workerImport = {
  regex: '^[^.]|(^|/)(ui|render|lab|styles)(/|$)',
  message: 'src/worker builds maps. It may only import from src/worker, src/core and src/game.',
};

// A replay needs the same numbers in every browser, and these may differ in the last digit.
const mathsMessage = 'Browsers may round this differently. Use src/core/maths.ts or Random.';
const exactMembers = 'abs|ceil|floor|imul|max|min|round|sign|sqrt|trunc|PI|SQRT2';
const inexactMaths = [
  `MemberExpression[object.name="Math"][property.name!=/^(${exactMembers})$/]`,
  ':not(MemberExpression) > Identifier[name="Math"]',
  'BinaryExpression[operator="**"]',
  'AssignmentExpression[operator="**="]',
].map((selector) => ({ selector, message: mathsMessage }));

const browserOnlyGlobals = Object.keys(globals.browser).filter(
  (name) => !(name in globals.builtin),
);

export default defineConfig(
  globalIgnores(['dist/']),
  js.configs.recommended,
  {
    files: ['**/*.ts'],
    extends: [tseslint.configs.recommendedTypeChecked, tseslint.configs.stylisticTypeChecked],
    languageOptions: { parserOptions: { projectService: true } },
  },
  {
    files: ['*.js', 'scripts/**/*.mjs'],
    languageOptions: { globals: globals.node },
  },
  {
    // Parts of this script run inside the page.
    files: ['scripts/browser/*.mjs'],
    languageOptions: { globals: globals.browser },
  },
  {
    files: ['src/**/*.ts'],
    rules: { 'no-restricted-imports': ['error', { patterns: [plainThreeImport] }] },
  },
  {
    files: ['src/render/**/*.ts'],
    rules: {
      'no-restricted-imports': ['error', { patterns: [plainThreeImport, interfaceImport] }],
    },
  },
  {
    files: ['src/game/**/*.ts'],
    rules: {
      'no-restricted-imports': ['error', { patterns: gameImports }],
      'no-restricted-globals': ['error', 'globalThis', ...browserOnlyGlobals],
      'no-restricted-syntax': ['error', ...inexactMaths],
    },
  },
  {
    files: ['src/worker/**/*.ts'],
    rules: { 'no-restricted-imports': ['error', { patterns: [workerImport] }] },
  },
  {
    files: ['src/sound/**/*.ts'],
    rules: { 'no-restricted-imports': ['error', { patterns: [soundImport] }] },
  },
  {
    files: ['src/ui/**/*.ts'],
    rules: { 'no-restricted-imports': ['error', { patterns: [viewImport] }] },
  },
  {
    // Core folders are at most one level deep, so two steps up always leaves src/core.
    files: ['src/core/**/*.ts'],
    rules: {
      'no-restricted-imports': ['error', { patterns: [packageImport, importAbove(2)] }],
      'no-restricted-globals': ['error', 'globalThis', ...browserOnlyGlobals],
      'no-restricted-syntax': [
        'error',
        ...inexactMaths,
        { selector: 'ImportExpression', message: 'Use static imports in src/core.' },
      ],
    },
  },
  {
    files: ['src/core/*.ts'],
    rules: {
      'no-restricted-imports': ['error', { patterns: [packageImport, importAbove(1)] }],
    },
  },
);
