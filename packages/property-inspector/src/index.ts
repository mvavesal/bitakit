// @bitakit/property-inspector – framework-free core: JSON paths, exact decimals, the schema description, validation and
// normalization, the registry of editors/descriptors/sections/validators/value types, and the editing session.
// React lives in "./react"; the kinds' normalizers and the service keys follow below.
export * from './core/json.js';
export * from './core/decimal.js';
export * from './core/schema.js';
export * from './core/validate.js';
export * from './core/definitions.js';
export * from './core/registry.js';
export * from './core/session.js';
export * from './core/assist.js';
export * from './core/open.js';
export * from './kinds.js';
export { inspectorRegistry, openInspectors } from './install.js';
