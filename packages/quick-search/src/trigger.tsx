'use client';
import { ActionButton, ActionShortcutLabel, useAction } from '@bitakit/ui/actions';
import { Button } from '@bitakit/ui/components';
import SearchIcon from 'reicon-react/icons/Search';
import { quickSearchActionId } from './constants.js';

/**
 * A native action button using the central input surface, never a second text input.
 *
 * Compact on phones (below `sm`) and in a narrow app bar (below 28rem of the bar's own width,
 * e.g. beside a docked assistant): only the Search icon shows, in the central icon Button's
 * square (`size-9`); the label stays as the button's accessible name (`sr-only`) and the
 * keyboard hint is hidden. Otherwise it shows the label and the shortcut.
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
        'quick-search-trigger rounded-md border-input bg-transparent hover:bg-(--control-surface) dark:hover:bg-(--control-surface) max-sm:size-9 max-sm:justify-center max-sm:px-0 @max-md/app-bar:size-9 @max-md/app-bar:justify-center @max-md/app-bar:px-0',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
      aria-haspopup="dialog"
    >
      <SearchIcon aria-hidden="true" className="text-muted-foreground" />
      <span className="quick-search-trigger-label max-sm:sr-only @max-md/app-bar:sr-only">
        {action?.title}
      </span>
      {action?.shortcut && (
        <kbd className="quick-search-shortcut quick-search-key max-sm:hidden @max-md/app-bar:hidden">
          <ActionShortcutLabel keys={action.shortcut.keys} />
        </kbd>
      )}
    </ActionButton>
  );
}
