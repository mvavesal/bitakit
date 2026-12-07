'use client';
import {
  definePlugin,
  defineService,
  type ServiceContext,
  type SettingHandle,
} from '@bitakit/core';
import { createThemeService, themeService } from './services/themes.js';
import { type ThemeLibrary } from './themes.js';
import { bundledThemes } from './bundled-themes.js';
import { selectTheme, saveThemeCopy, updateTheme, deleteTheme } from './actions/themes.js';
import { testNotification } from './actions/test-notification.js';
import WindowIcon from 'reicon-react/icons/Window';
import SidebarIcon from 'reicon-react/icons/Sidebar';
import { shellSlots } from './slots.js';
import { appearanceSettings, defaultFrame, type ShellFrame } from './appearance.js';
import { parseShellOptions, type ShellOptions } from './options.js';
import { notificationService, translatedNotifications } from './services/notifications.js';
import { createNotificationService } from './ui/notification-queue.js';
import { ShellNotifications } from './ui/providers/notifications.js';
import { AppearanceSettings } from './ui/settings/appearance.js';
import { LayoutSettings } from './ui/settings/layout.js';
import { ShellTheme } from './ui/providers/theme.js';

/** `app.services.notifications` on HeroUI's toast queue, translated through `i18n`. */
const notifications = defineService(
  ({ services, onStop }: ServiceContext) => {
    const queue = createNotificationService();
    onStop(queue.dispose);
    return translatedNotifications(queue, services, queue.assertActive);
  },
  { provides: notificationService },
);

/**
 * The Shell plugin: appearance settings, the notification service and the providers that
 * project the theme and render the toast region. `AppShell` renders the frame.
 */
export function shellPlugin(options: ShellOptions = {}) {
  const {
    navigationSlot = 'shell.navigation',
    presets = [],
    themes = [],
    pluginThemes = {},
    frame: { userChoice = true, ...configured } = {},
    auth = {},
  } = parseShellOptions(options);
  // An option written as `undefined` is an option not set.
  const frame: ShellFrame = {
    ...defaultFrame,
    ...Object.fromEntries(Object.entries(configured).filter(([, value]) => value !== undefined)),
  };
  return definePlugin({
    id: 'shell',
    metadata: {
      tags: ['system', 'design'],
      icon: WindowIcon,
      name: 'App Shell',
      description:
        'Application frame for BitaKit apps: navigation layouts, slots, appearance settings and notifications.',
    },
    config: {
      navigationSlot,
      frame: { ...frame, userChoice },
      auth: { ...auth, layout: auth.layout ?? 'centered', form: auth.form ?? 'start' },
    },
    slots: shellSlots,
    settings: appearanceSettings(presets, frame, userChoice),
    services: {
      notifications,
      themes: defineService(
        ({ settings }) =>
          createThemeService(
            (settings as unknown as { shell: { themeLibrary: SettingHandle<ThemeLibrary> } }).shell
              .themeLibrary,
            bundledThemes,
            themes,
            pluginThemes,
          ),
        { provides: themeService },
      ),
    },
    actions: { testNotification, selectTheme, saveThemeCopy, updateTheme, deleteTheme },
    ui: {
      settings: {
        component: AppearanceSettings,
        pages: [
          {
            id: 'layout',
            path: 'layout',
            title: 'Layout',
            description: 'Navigation, sidebar, spacing and notification position.',
            icon: SidebarIcon,
            order: -4,
            component: LayoutSettings,
          },
        ],
      },
      providers: [
        { id: 'shell.theme', component: ShellTheme },
        { id: 'shell.notifications', component: ShellNotifications },
      ],
      slots: [],
    },
  });
}
