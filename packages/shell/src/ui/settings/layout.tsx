'use client';
import type { ReactNode } from 'react';
import {
  Action,
  useBitaKit,
  useSettingsCatalog,
  useSlot,
  useTranslation,
  type SettingsCatalogField,
} from '@bitakit/ui';
import { Button, FieldGroup } from '@bitakit/ui/components';
import { Card, CardContent } from '../../components/ui/card.js';
import { useShellFrame } from '../../components/app-shell.js';
import { AppearanceField } from './appearance-field.js';

/** Uses the Shell's existing field declarations and confirmed settings values. */
export function LayoutSettings({
  renderField,
}: {
  renderField?: (field: SettingsCatalogField) => ReactNode;
}) {
  const section = useSettingsCatalog().find((entry) => entry.id === 'shell');
  // The frame settings describe Shell's own frame: where the navigation is, then the options of
  // the sidebar or of the navigation bar, whichever shows. A frame that replaces it
  // (`layout.app`) draws its own, and an app may keep its frame fixed (`frame.userChoice`): in
  // both cases a choice would change nothing, so none is offered.
  const { runtime } = useBitaKit();
  const replaced = useSlot('layout.app').items.length > 0;
  const frame = useShellFrame();
  const choice = !replaced && runtime.configuration.plugin('shell').get('frame.userChoice', true);
  const names = [
    ...(choice
      ? frame.navigation === 'sidebar'
        ? ['layout', 'sidebar', 'sidebarSide', 'sidebarCollapse']
        : ['layout', 'navbar']
      : []),
    'contentWidth',
    'density',
    'toasts',
  ];
  const t = useTranslation();
  const text = (key: string, fallback: string) => t(`shell.ui.themes.${key}`, undefined, fallback);
  return (
    <Card>
      <CardContent>
        <FieldGroup className="gap-6">
          {section?.fields
            .filter((field) => names.includes(field.name))
            .map((field) => (
              <div key={field.key} className="flex items-end gap-2">
                <div className="min-w-0 flex-1">
                  {renderField ? renderField(field) : <AppearanceField field={field} />}
                </div>
                {field.name === 'toasts' && (
                  <Action
                    id="shell.testNotification"
                    input={{
                      message: text('testNotificationMessage', 'This is a test notification.'),
                    }}
                  >
                    <Button variant="outline">{text('testNotification', 'Test')}</Button>
                  </Action>
                )}
              </div>
            ))}
        </FieldGroup>
      </CardContent>
    </Card>
  );
}
