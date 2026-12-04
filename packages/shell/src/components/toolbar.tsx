'use client';
import { Action, useSlot, useTranslation, type ActionControl } from '@bitakit/ui';
import { ActionBadge, Button } from '@bitakit/ui/components';

/** The icon, the title and the Action's `badge`. */
function Content({ action }: { action: ActionControl }) {
  const Icon = action.icon;
  return (
    <>
      {Icon ? <Icon aria-hidden="true" /> : null}
      {action.title}
      <ActionBadge badge={action.badge} />
    </>
  );
}

/** Standard Action controls in the trailing header area of either Shell layout. */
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
      {toolbar.items.map((item) =>
        item.action.href !== undefined ? (
          <Button key={item.key} asChild>
            <Action id={item.action} kind="link">
              <a>
                <Content action={item.action} />
              </a>
            </Action>
          </Button>
        ) : (
          <Action key={item.key} id={item.action}>
            <Button>
              <Content action={item.action} />
            </Button>
          </Action>
        ),
      )}
    </div>
  );
}
