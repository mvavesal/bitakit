import { defineSettings, setting } from '@bitakit/core';
import SunIcon from 'reicon-react/icons/Sun';
import MoonIcon from 'reicon-react/icons/Moon';
import MonitorIcon from 'reicon-react/icons/Monitor';
import SidebarIcon from 'reicon-react/icons/Sidebar';
import NavbarIcon from 'reicon-react/icons/Window2';
import PaletteIcon from 'reicon-react/icons/Palette';
import ArrowUpIcon from 'reicon-react/icons/ArrowUp';
import ArrowUpLeftIcon from 'reicon-react/icons/ArrowUpLeft';
import ArrowUpRightIcon from 'reicon-react/icons/ArrowUpRight';
import ArrowDownIcon from 'reicon-react/icons/ArrowDown';
import ArrowDownLeftIcon from 'reicon-react/icons/ArrowDownLeft';
import ArrowDownRightIcon from 'reicon-react/icons/ArrowDownRight';
import { themeLibrarySchema, type ThemeLibrary } from './themes.js';
import type { ShellPreset } from './options.js';

export type ShellLayout = 'sidebar' | 'navbar';
/**
 * The sidebar's surface: `inset` (the page is a card beside it), `floating` (the sidebar is a card
 * of its own) or `classic` (flush with the window's edge, a line between it and the page).
 */
export type ShellSidebarStyle = 'inset' | 'floating' | 'classic';
export type ShellSidebarSide = 'left' | 'right';
/** What a collapsed sidebar leaves: nothing (`hidden`) or a column of icons (`icons`). */
export type ShellSidebarCollapse = 'hidden' | 'icons';
/**
 * Where the navigation bar shows its links: after the brand (`inline`), in a row of their own
 * under it (`stacked`) or in the middle of the bar (`centered`).
 */
export type ShellNavbarStyle = 'inline' | 'stacked' | 'centered';
/**
 * Shell's own frame as it renders: where the navigation is, and how the sidebar and the navigation
 * bar look. Each field is a Layout setting (`shell.layout`, `shell.sidebar`, `shell.sidebarSide`,
 * `shell.sidebarCollapse`, `shell.navbar`) whose default an app sets with the Shell option `frame`.
 */
export type ShellFrame = {
  navigation: ShellLayout;
  sidebar: ShellSidebarStyle;
  sidebarSide: ShellSidebarSide;
  sidebarCollapse: ShellSidebarCollapse;
  navbar: ShellNavbarStyle;
};
/** The frame of an app that configures none: the sidebar as an inset, hidden when collapsed. */
export const defaultFrame: ShellFrame = Object.freeze({
  navigation: 'sidebar',
  sidebar: 'inset',
  sidebarSide: 'left',
  sidebarCollapse: 'hidden',
  navbar: 'inline',
});
/** The settings that describe the frame, by the `ShellFrame` field each one is. */
export const frameSettings = Object.freeze({
  navigation: 'layout',
  sidebar: 'sidebar',
  sidebarSide: 'sidebarSide',
  sidebarCollapse: 'sidebarCollapse',
  navbar: 'navbar',
} as const satisfies Record<keyof ShellFrame, string>);
export type NotificationPlacement =
  | 'top start'
  | 'top'
  | 'top end'
  | 'bottom start'
  | 'bottom'
  | 'bottom end';

/**
 * Appearance settings, shared by the Themes and Layout pages: `shell.mode` and `shell.toasts` belong to the device, the others to
 * the user. Labels and descriptions resolve from `shell.settings.*` in the Shell locales; the
 * English labels here are fallbacks. `preset` exists only when presets are configured. `frame` is
 * the app's own frame (the Shell option): the default of each frame setting. With
 * `userChoice: false` those settings are hidden: no generated page or search offers them.
 */
export function appearanceSettings(
  presets: readonly ShellPreset[],
  frame: ShellFrame = defaultFrame,
  userChoice = true,
) {
  const hidden = !userChoice;
  return defineSettings(
    {
      themeLibrary: setting({
        default: { selected: 'shell:default', custom: [] } as ThemeLibrary,
        schema: themeLibrarySchema,
        hidden: true,
      }),
      mode: setting({
        default: 'system',
        scope: 'device',
        control: 'cards',
        label: 'Color scheme',
        options: [
          { value: 'light', label: 'Light', icon: SunIcon },
          { value: 'dark', label: 'Dark', icon: MoonIcon },
          { value: 'system', label: 'System', icon: MonitorIcon },
        ],
      }),
      layout: setting({
        default: frame.navigation,
        hidden,
        control: 'cards',
        label: 'Navigation',
        options: [
          { value: 'sidebar', label: 'Sidebar', icon: SidebarIcon },
          { value: 'navbar', label: 'Navigation bar', icon: NavbarIcon },
        ],
      }),
      sidebar: setting({
        default: frame.sidebar,
        hidden,
        control: 'cards',
        label: 'Sidebar style',
        options: [
          { value: 'inset', label: 'Inset' },
          { value: 'floating', label: 'Floating' },
          { value: 'classic', label: 'Classic' },
        ],
      }),
      sidebarSide: setting({
        default: frame.sidebarSide,
        hidden,
        control: 'cards',
        label: 'Sidebar side',
        options: [
          { value: 'left', label: 'Left' },
          { value: 'right', label: 'Right' },
        ],
      }),
      sidebarCollapse: setting({
        default: frame.sidebarCollapse,
        hidden,
        control: 'cards',
        label: 'Collapsed sidebar',
        options: [
          { value: 'hidden', label: 'Hidden' },
          { value: 'icons', label: 'Icons' },
        ],
      }),
      navbar: setting({
        default: frame.navbar,
        hidden,
        control: 'cards',
        label: 'Navigation bar style',
        options: [
          { value: 'inline', label: 'One row' },
          { value: 'stacked', label: 'Two rows' },
          { value: 'centered', label: 'Centered' },
        ],
      }),
      contentWidth: setting({
        default: 'contained',
        control: 'cards',
        label: 'Content width',
        options: [
          { value: 'contained', label: 'Centered container' },
          { value: 'full', label: 'Full width' },
        ],
      }),
      ...(presets.length
        ? {
            preset: setting({
              default: 'default',
              control: 'cards',
              label: 'Theme',
              options: [
                { value: 'default', label: 'Default' },
                ...presets.map(({ id, label }) => ({ value: id, label })),
              ],
            }),
          }
        : {}),
      density: setting({
        default: 'comfortable',
        control: 'cards',
        label: 'Density',
        options: [
          { value: 'comfortable', label: 'Comfortable' },
          { value: 'compact', label: 'Compact' },
        ],
      }),
      corners: setting({
        default: 'default',
        control: 'radio',
        label: 'Corners',
        options: [
          { value: 'default', label: 'Default' },
          { value: 'round', label: 'Round' },
          { value: 'square', label: 'Square' },
        ],
      }),
      toasts: setting({
        default: 'bottom',
        scope: 'device',
        control: 'select',
        label: 'Notification position',
        options: [
          { value: 'top start', label: 'Top start', icon: ArrowUpLeftIcon },
          { value: 'top', label: 'Top center', icon: ArrowUpIcon },
          { value: 'top end', label: 'Top end', icon: ArrowUpRightIcon },
          { value: 'bottom start', label: 'Bottom start', icon: ArrowDownLeftIcon },
          { value: 'bottom', label: 'Bottom center', icon: ArrowDownIcon },
          { value: 'bottom end', label: 'Bottom end', icon: ArrowDownRightIcon },
        ],
      }),
    },
    { title: 'Themes', path: 'theme', icon: PaletteIcon, category: 'appearance', order: -5 },
  );
}
