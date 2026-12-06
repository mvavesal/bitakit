'use client';
import { Action, useSlot, useTranslation, type ActionControl } from '@bitakit/ui';
import { ActionBadge, Button } from '@bitakit/ui/components';

/**
 * The icon, the title and the Action's `badge`. On phones an Action with an icon shows the icon
 * alone (the title stays for screen readers), so the bar keeps to one line.
 */
function Content({ action }: { action: ActionControl }) {
  const Icon = action.icon;
  return (
    <>
      {Icon ? <Icon aria-hidden="true" /> : null}
      {Icon ? <span className="max-sm:sr-only">{action.title}</span> : action.title}
      <ActionBadge badge={action.badge} />
    </>
  );
}

/**
 * Standard Action controls in the trailing header area of either Shell layout. The first Action
 * is the bar's one primary button; the others are outlined, so the bar has one clear main action.
 */
export function ShellToolbar() {
  const toolbar = useSlot('shell.toolbar');
  const t = useTranslation();
  if (toolbar.error) throw toolbar.error;
  if (!toolbar.items.length) return null;
  return (
    <div
      role="group"
      aria-label={t('shell.ui.toolbar', undefined, 'App actions')}
      className="flex min-w-0 flex-wrap items-center gap-2"
    >
      {toolbar.items.map((item, index) =>
        item.action.href !== undefined ? (
          <Button key={item.key} variant={index ? 'outline' : 'default'} asChild>
            <Action id={item.action} kind="link">
              <a>
                <Content action={item.action} />
              </a>
            </Action>
          </Button>
        ) : (
          <Action key={item.key} id={item.action}>
            <Button variant={index ? 'outline' : 'default'}>
              <Content action={item.action} />
            </Button>
          </Action>
        ),
      )}
    </div>
  );
}
