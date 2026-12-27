const { withAppBuildGradle } = require('expo/config-plugins');

const DEBUG_SIGNING = 'signingConfig signingConfigs.debug';

const UPLOAD_KEY = `
        if (project.hasProperty('BLUETAPE_UPLOAD_STORE_FILE')) {
            upload {
                storeFile file(BLUETAPE_UPLOAD_STORE_FILE)
                storePassword BLUETAPE_UPLOAD_STORE_PASSWORD
                keyAlias BLUETAPE_UPLOAD_KEY_ALIAS
                keyPassword BLUETAPE_UPLOAD_KEY_PASSWORD
            }
        }`;

/**
 * Signs release builds with the Google Play upload key named in
 * `~/.gradle/gradle.properties`. A machine without it signs with the public
 * debug key, which Google Play refuses.
 */
module.exports = (config) =>
  withAppBuildGradle(config, (mod) => {
    const gradle = mod.modResults.contents;
    const release = gradle.lastIndexOf(DEBUG_SIGNING);
    if (release === gradle.indexOf(DEBUG_SIGNING) || !gradle.includes('signingConfigs {')) {
      throw new Error('withUploadKey: build.gradle no longer has the signing block it edits');
    }
    mod.modResults.contents = (
      gradle.slice(0, release) +
      "signingConfig signingConfigs.findByName('upload') ?: signingConfigs.debug" +
      gradle.slice(release + DEBUG_SIGNING.length)
    ).replace('signingConfigs {', `signingConfigs {${UPLOAD_KEY}`);
    return mod;
  });
