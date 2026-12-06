'use client';
export type {} from './navigation.js';
export { SettingsRoute, type SettingsRouteProps } from './components/settings-route.js';
export { SettingsShell, type SettingsShellProps } from './components/settings-shell.js';
export {
  SettingsNavigation,
  type SettingsNavigationProps,
} from './components/settings-navigation.js';
export { SettingsPage, type SettingsPageProps } from './components/settings-page.js';
export { useSettingsSections } from './components/use-settings-sections.js';
export {
  SettingsSectionPage,
  type SettingsSectionPageProps,
} from './components/settings-section-page.js';
export { SettingsFields, type SettingsFieldsProps } from './components/settings-fields.js';
export { SettingField, type SettingFieldProps } from './components/setting-field.js';
export {
  SwitchControl,
  SelectControl,
  RadioControl,
  CardsControl,
  TextControl,
  TextareaControl,
  NumberControl,
  ListControl,
  CheckboxesControl,
  controlFor,
  type SettingControlProps,
} from './components/controls.js';
export { SettingsOverview, type SettingsOverviewProps } from './components/settings-overview.js';
export { PluginsOverview } from './components/plugins-overview.js';
export { settingsCategories, type SettingsCategory } from './categories.js';
export { sectionHref, settingAnchor, settingHref } from './paths.js';
export type { SettingsCatalogSection, SettingsCatalogField } from '@bitakit/ui';

export { ScrollArea, ScrollBar } from './components/ui/scroll-area.js';

export { settingsSlots } from './slots.js';
