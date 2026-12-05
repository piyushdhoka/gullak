// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

module.exports = defineConfig([
  expoConfig,
  {
    // src/components/pinui is vendored from pinui.xyz and kept as published.
    ignores: ['dist/*', 'src/components/pinui/*'],
  },
]);
