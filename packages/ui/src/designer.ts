'use client';
// The shared desk of a designer screen: a canvas beside a properties panel, with a toolbar, full screen,
// a selection frame, floating block tools and drag and drop. Its own entry (`@bitakit/ui/designer`), so an
// app without a designer does not load the drag-and-drop library.
export {
  DesignerFrame,
  useDesignerFullscreenToggle,
  useDesignerProperties,
  type DesignerFrameProps,
  type DesignerProperties,
} from './designer/frame.js';
export { DesignerToolbar } from './designer/toolbar.js';
export {
  DesignerFullscreen,
  DesignerFullscreenToggle,
  fullscreenDialogLayout,
} from './designer/fullscreen.js';
export { DesignerPropertyHead, DesignerPropertyPanel } from './designer/property-panel.js';
export { SelectionFrame } from './designer/selection-frame.js';
export { DesignerFloatingToolbar } from './designer/floating-toolbar.js';
export { DesignerInsertButton } from './designer/insert-button.js';
export * from './designer/sortable.js';
