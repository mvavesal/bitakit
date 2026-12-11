// React layer of @bitakit/property-inspector: the component, its provider and hooks, the built-in editors and the host kit.
export { PropertyInspector, InspectorSectionHeading } from './property-inspector.js';
export {
  InspectorProvider,
  useBoundInspector,
  useInspectorContext,
  useInspectorSnapshot,
  useInspectorSession,
  createDefaultInspectorRegistry,
} from './context.js';
export { builtInEditors } from './editors.js';
export { plainKit, type InspectorKit } from './kit.js';
export { inspectorSay, inspectorTexts, type InspectorSay } from './texts.js';
export {
  defineInspectorEditor,
  type InspectorEditorProps,
  type InspectorEditorComponent,
  type ReactInspectorEditor,
} from './types.js';
