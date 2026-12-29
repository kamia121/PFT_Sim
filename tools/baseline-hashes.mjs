#!/usr/bin/env node
/**
 * Builds the 50 baseline cases used by tests/scenario-regression.test.mjs and prints (or writes) their
 * SHA-256 hashes. The stored fixture was generated from the commit before the scenario thread (2ac98e3);
 * re-running this tool with scenario level 'none' must reproduce it. The additive top-level `scenario`
 * field is excluded from the hash.
 * Usage: node tools/baseline-hashes.mjs [--write]
 */
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import { loadDatasets } from '../src/reference/load.js';
import { archetypesOf, TECHNIQUE_LEVELS } from '../src/core/descriptor.js';
import { buildCase } from '../src/core/case.js';

/** The historical descriptors cover the archetypes every version can make. */
const ARCHETYPES = archetypesOf(2);

export const BASELINE_DESCRIPTORS = Array.from({ length: 50 }, (_, i) => ({
  seed: 1000 + 37 * i,
  archetype: ARCHETYPES[i % ARCHETYPES.length],
  technique: TECHNIQUE_LEVELS[i % 3],
  severity: 1 + (i % 3),
  panel: i % 7 === 6 ? 'spirometry' : 'full',
}));

export function hashCase(c) {
  const { scenario, ...rest } = c;
  return createHash('sha256').update(JSON.stringify(rest)).digest('hex');
}

if (import.meta.url === `file://${process.argv[1]}`) {
  throw new Error('Historical identity fixtures are immutable. Use tools/versioned-regression-hashes.mjs for reviewed current-version snapshots.');
}
