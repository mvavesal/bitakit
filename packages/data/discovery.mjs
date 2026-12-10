import { generateData } from './generate.mjs';

/** This package adds no contribution kind: model files are data, read by the generation step. */
export default function discovery() {
  return [];
}

/**
 * The generation step: joins `server/models/*.zmodel` of every module in the build into
 * `src/bitakit.gen.data/` (the joined schema and the typed client files).
 */
export async function generate(context) {
  await generateData(context);
}
