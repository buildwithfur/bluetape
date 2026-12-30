const { createHash } = require('node:crypto');
const { mkdir, readFile, rename, writeFile } = require('node:fs/promises');
const path = require('node:path');
const { gunzipSync } = require('node:zlib');
const { withDangerousMod } = require('expo/config-plugins');

const FOLDER = path.join(__dirname, '../modules/on-phone-speech/model');

/** The same files in two places, in case one is gone. */
const SOURCES = [
  'https://raw.githubusercontent.com/dkaraush/tinyasr/c2e03f26442ab2e4b9e14c3919a85eede2f86d84/models',
  'https://huggingface.co/TelegramMessenger/TinyASR/resolve/0b8ad96c026b90e3d47e20fa2b3d7b0c87a68239/models',
];

const FILES = [
  {
    name: 'speech.tzf',
    // Of the four with English, this one heard it best.
    source: 'en-ru-uk.tzf.gz',
    sha256: '78ab8bfdf294829dcc804ec9403283bb9ce4e69483ea59812c49ea5934b7ee69',
  },
  {
    name: 'voice.onnx',
    source: 'silero_vad.onnx.gz',
    sha256: 'f6f4407b41e05e277e7f5cfd9b9ae957b1dfe763c6076a934734c0b448e09b31',
  },
];

const isRight = (data, { sha256 }) => createHash('sha256').update(data).digest('hex') === sha256;

async function download(file) {
  const problems = [];
  for (const base of SOURCES) {
    const url = `${base}/${file.source}`;
    try {
      const response = await fetch(url);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = gunzipSync(Buffer.from(await response.arrayBuffer()));
      if (!isRight(data, file)) throw new Error('not the expected file');
      return data;
    } catch (error) {
      problems.push(`${url}: ${error.message}`);
    }
  }
  throw new Error(`withSpeechModel: ${file.name} could not be downloaded\n${problems.join('\n')}`);
}

async function fetchModel() {
  await mkdir(FOLDER, { recursive: true });
  for (const file of FILES) {
    const target = path.join(FOLDER, file.name);
    const known = await readFile(target).catch(() => null);
    if (known && isRight(known, file)) continue;
    await writeFile(`${target}.part`, await download(file));
    await rename(`${target}.part`, target);
  }
}

/**
 * Downloads the model that `on-phone-speech` puts in the app. It is 40 MB, so
 * it isn't in the repository.
 */
module.exports = (config) =>
  ['ios', 'android'].reduce(
    (all, platform) =>
      withDangerousMod(all, [
        platform,
        async (mod) => {
          await fetchModel();
          return mod;
        },
      ]),
    config,
  );
