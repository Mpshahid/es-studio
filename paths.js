// Where ES Studio finds its tools. Everything lives in this folder, unless you point somewhere else with these settings of your PC.
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = fileURLToPath(new URL('.', import.meta.url)), own = join(HERE, '.venv', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python');
export const LIBRARY = process.env.ES_LIBRARY || join(HERE, 'library'); // the 3D models, and catalog.json that lists them
export const PYTHON = process.env.ES_PYTHON || own; // speaks the narration and makes the sound
export const VOICES = process.env.ES_VOICES || join(HERE, 'voices'); // the Kokoro voice
export const VIDEOS = process.env.ES_VIDEOS || join(HERE, 'videos'); // everything the agents make
export const WORKSHOP = process.env.ES_WORKSHOP || ''; // optional: a folder with one folder for each video you made before, so topics do not repeat
export const hasVoice = () => existsSync(PYTHON) && existsSync(join(VOICES, 'kokoro-v1.0.onnx')) && existsSync(join(VOICES, 'voices-v1.0.bin'));
