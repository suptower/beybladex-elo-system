import js from '@eslint/js';
import globals from 'globals';

// The pages load plain <script> files that share one global scope, so functions
// defined in one file are used in another. That makes `no-undef` and top-level
// `no-unused-vars` meaningless here; everything else from eslint:recommended stays on.
export default [
    { ignores: ['docs/vis-network.min.js', 'docs/version.js', 'node_modules/**'] },
    js.configs.recommended,
    {
        files: ['docs/**/*.js'],
        languageOptions: {
            ecmaVersion: 2022,
            sourceType: 'script',
            globals: { ...globals.browser, ...globals.es2021 }
        },
        rules: {
            'no-undef': 'off',
            'no-unused-vars': ['warn', { vars: 'local', args: 'none', caughtErrors: 'none' }],
            'no-empty': ['error', { allowEmptyCatch: true }],
            'no-case-declarations': 'warn'
        }
    }
];
