/* eslint-disable @typescript-eslint/no-require-imports -- Expo loads config plugins as CommonJS */
// A18: signs release builds with the founder's key from credentials/keystore.properties
// (git-ignored). Without that file, release builds stay on the debug key (local checks only).
const { withAppBuildGradle } = require('expo/config-plugins');
const fs = require('node:fs');
const path = require('node:path');

const MARK = '// atithiflow-release-signing';

module.exports = function withReleaseSigning(config) {
  return withAppBuildGradle(config, (cfg) => {
    const props = path.join(cfg.modRequest.projectRoot, 'credentials', 'keystore.properties');
    if (!fs.existsSync(props) || cfg.modResults.contents.includes(MARK)) return cfg;
    const dir = path.join(cfg.modRequest.projectRoot, 'credentials').replace(/\\/g, '/');
    let g = cfg.modResults.contents;
    g = g.replace(
      /signingConfigs \{/,
      `signingConfigs {
        ${MARK}
        release {
            def p = new Properties()
            file("${dir}/keystore.properties").withInputStream { p.load(it) }
            storeFile file("${dir}/" + p['storeFile'])
            storePassword p['storePassword']
            keyAlias p['keyAlias']
            keyPassword p['keyPassword']
        }`,
    );
    g = g.replace(/(release \{\s*\n(?:\s*\/\/[^\n]*\n)*\s*)signingConfig signingConfigs\.debug/, '$1signingConfig signingConfigs.release');
    cfg.modResults.contents = g;
    return cfg;
  });
};
