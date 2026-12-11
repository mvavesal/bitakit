'use client';
export { StandardActionMenu } from './components/standard-action-menu.js';
export { ActionBadge, hasActionBadge, type ActionBadgeProps } from './components/action-badge.js';
export * from './components/primitives/button.js';
export * from './components/primitives/button-group.js';
export * from './components/primitives/dropdown-menu.js';
export * from './components/primitives/sidebar.js';
export * from './components/primitives/navigation-menu.js';
export * from './components/primitives/input.js';
export * from './components/primitives/input-group.js';
export * from './components/primitives/empty.js';
export * from './components/primitives/separator.js';
export * from './components/primitives/sheet.js';
export * from './components/primitives/skeleton.js';
export * from './components/primitives/tooltip.js';
export { AppBar, type AppBarProps } from './components/app-bar.js';
export {
  ActionSidebarNavigation,
  ActionNavigationMenu,
  type ActionNavigationProps,
} from './components/action-navigation.js';
export { ConfirmDialog } from './components/confirm-dialog.js';
export * from './components/primitives/field.js';
export * from './components/primitives/radio-group.js';
export * from './components/primitives/checkbox.js';
export * from './components/primitives/label.js';
export * from './components/primitives/badge.js';
export * from './components/primitives/dialog.js';
export * from './components/primitives/page-header.js';
export * from './components/primitives/back-link.js';
export { standardBitaKitUI } from './components/standard-foundation-ui.js';

export {
  StandardBitaKitRuntimeProvider,
  type StandardBitaKitRuntimeProviderProps,
} from './components/standard-foundation-provider.js';

export * from './components/primitives/item.js';
export * from './components/primitives/card.js';
export * from './components/primitives/card-surface.js';
export * from './components/primitives/carousel.js';

// Shared screen parts (moved from KnightCMS, 2026-12): surfaces, choices, states, details and the
// side panel. Their look comes from the theme tokens; an app theme changes tokens, never a part.
export * from './components/primitives/accordion.js';
export * from './components/primitives/collapsible.js';
export * from './components/primitives/hover-card.js';
export * from './components/primitives/popover.js';
export * from './components/primitives/scroll-area.js';
export * from './components/primitives/tabs.js';
export * from './components/primitives/segmented.js';
export * from './components/primitives/select.js';
export * from './components/primitives/switch.js';
export * from './components/primitives/textarea.js';
export * from './components/primitives/table.js';
export * from './components/primitives/choice-list.js';
export * from './components/primitives/details.js';
export * from './components/primitives/described-fields.js';
export * from './components/primitives/status-chip.js';
export * from './components/primitives/status-dot.js';
export * from './components/primitives/spinner.js';
export * from './components/primitives/alert.js';
export * from './components/primitives/alert-message.js';
export * from './components/primitives/help-hint.js';
export * from './components/primitives/copy-field.js';
export * from './components/primitives/resizable.js';
export * from './components/primitives/side-panel.js';
// Figures: a bar for what is used, a row of numbers, one series of bars (2026-12-11, from KnightCMS).
export * from './components/primitives/progress.js';
export * from './components/primitives/stat-tiles.js';
export * from './components/primitives/bar-chart.js';
// Chat parts: the prompt, a model's answer and code in it (2026-12-11, from KnightCMS's assistant).
export * from './components/primitives/prompt-box.js';
export * from './components/primitives/code-block.js';
export * from './components/primitives/reply-text.js';
