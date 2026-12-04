'use client';
import { ActionButton, ActionShortcutLabel, useAction } from '@bitakit/ui/actions';
import { Button } from '@bitakit/ui/components';
import SearchIcon from 'reicon-react/icons/Search';
import { quickSearchActionId } from './constants.js';

/**
 * A native action button using the central input surface, never a second text input.
 *
 * Below `sm` (phones) it is compact: only the Search icon shows, in the central icon Button's
 * square (`size-9`); the label stays as the button's accessible name (`sr-only`) and the
 * keyboard hint is hidden. From `sm` it shows the label and the shortcut.
 */
export function QuickSearchTrigger({ className }: { className?: string }) {
  const action = useAction(quickSearchActionId);
  return (
    <ActionButton
      action={quickSearchActionId}
      as={Button}
      variant="outline"
      data-slot="input"
      className={[
        'quick-search-trigger rounded-md border-input bg-transparent hover:bg-(--control-surface) dark:hover:bg-(--control-surface) max-sm:size-9 max-sm:px-0',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
      aria-haspopup="dialog"
    >
      <SearchIcon aria-hidden="true" className="text-muted-foreground" />
      <span className="quick-search-trigger-label max-sm:sr-only">{action?.title}</span>
      {action?.shortcut && (
        <kbd className="quick-search-shortcut quick-search-key max-sm:hidden">
          <ActionShortcutLabel keys={action.shortcut.keys} />
        </kbd>
      )}
    </ActionButton>
  );
}
