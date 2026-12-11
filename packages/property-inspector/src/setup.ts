import { getService, type Setup } from '@bitakit/core';
import { inspectorRegistry } from './install.js';

/** Two plugins that replace the same editor without saying which wins stop the start, by name. */
const setup: Setup = ({ services }) => {
  const problems = getService(services, inspectorRegistry).problems();
  if (problems.length)
    throw new Error(`Property inspector: ${problems.map((problem) => problem.message).join(' ')}`);
};
export default setup;
