/**
 * Writes tests/fixtures/source-corrected-markup.json: the SHA-256 of the current practice and sheet markup. Run it only after the
 * markup of a changed generator or text has been read and accepted: node tools/source-corrected-markup.mjs "reason for the change"
 * The historical fixture (tools/practice-markup-hashes.mjs) is not touched.
 */
import fs from 'node:fs';
import { currentHashes } from './practice-markup-hashes.mjs';
import { TRACE_RENDERING_ID } from '../src/core/trace-texture.js';
import { GENERATOR_VERSION } from '../src/core/standards.js';

const reason = process.argv[2];
if (!reason) throw new Error('state the reason for the new snapshot');
const out = { reason, generatorVersion: GENERATOR_VERSION, traceRendering: TRACE_RENDERING_ID, ...currentHashes() };
fs.writeFileSync(new URL('../tests/fixtures/source-corrected-markup.json', import.meta.url), `${JSON.stringify(out, null, 1)}\n`);
