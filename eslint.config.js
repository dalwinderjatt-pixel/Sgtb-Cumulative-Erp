import firebaseRulesPlugin from '@firebase/eslint-plugin-security-rules';

export default [
  {
    ignores: ['dist/**/*', 'dist-electron/**/*', 'node_modules/**/*', 'Bhullar5/**/*'],
  },
  firebaseRulesPlugin.configs['flat/recommended'],
];
