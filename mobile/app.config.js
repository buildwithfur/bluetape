const { existsSync } = require('node:fs');

/**
 * Firebase gives you this file, and it stays out of the public repository.
 * Without it the app builds, but Android phones get no pushes.
 */
const googleServicesFile = './google-services.json';

module.exports = ({ config }) => ({
  ...config,
  android: {
    ...config.android,
    ...(existsSync(`${__dirname}/${googleServicesFile}`) ? { googleServicesFile } : {}),
  },
});
