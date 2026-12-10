'use client';
import {
  useEffect,
  useState,
  type ComponentProps,
  type ComponentType,
  type ReactNode,
} from 'react';
import { cn } from 'cn';
import ArrowDown from 'reicon-react/icons/ArrowDown';
import ArrowSwapHorizontal from 'reicon-react/icons/ArrowSwapHorizontal';
import ArrowUp from 'reicon-react/icons/ArrowUp';
import ChevronDown from 'reicon-react/icons/ChevronDown';
import ChevronRight from 'reicon-react/icons/ChevronRight';
import Document from 'reicon-react/icons/Document';
import DocumentCopy from 'reicon-react/icons/DocumentCopy';
import Key from 'reicon-react/icons/Key';
import Link from 'reicon-react/icons/Link';
import Lock from 'reicon-react/icons/Lock';
import Plus from 'reicon-react/icons/Plus';
import RotateLeft from 'reicon-react/icons/RotateLeft';
import SearchNormal from 'reicon-react/icons/SearchNormal';
import Trash4 from 'reicon-react/icons/Trash4';
import { Action, useService, useSlot } from '@bitakit/ui';
import {
  AlertMessage,
  Button,
  HelpHint,
  Input,
  Segmented,
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Switch,
  Textarea,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@bitakit/ui/components';
import type { PropertyToolContext } from '../core/assist.js';
import type { OpenInspectors } from '../core/open.js';
import type { EditorBindings, InspectorRegistry } from '../core/registry.js';
import { InspectorProvider } from './context.js';
import type { InspectorKit } from './kit.js';
import type { InspectorSay } from './texts.js';

// The Inspector drawn with BitaKit's own controls (`@bitakit/ui/components`), after a design tool's property panel:
// filled 32px controls (44px on touch) in the theme's control radius. An app with richer controls (a number field
// with scrub handle, a colour picker, a date picker) spreads this kit and replaces those entries.

/** Shared appearance of the Inspector's controls, also for contributed editors. */
export const inspectorFilled =
  'border-transparent bg-muted/70 shadow-none hover:bg-muted focus-visible:bg-background dark:bg-input/40';
export const inspectorCompact = `h-8 px-2 text-xs md:text-xs pointer-coarse:h-11 ${inspectorFilled}`;
export const inspectorSelect = `h-8 w-full px-2 text-xs font-normal pointer-coarse:h-11 ${inspectorFilled} border-transparent! bg-muted/70! bg-none! shadow-none! hover:bg-muted! dark:bg-input/40!`;

const choiceIcons: Record<string, ComponentType<{ 'aria-hidden'?: boolean | 'true' }>> = {
  Link,
  Key,
  ArrowSwapHorizontal,
  Document,
  DocumentCopy,
};

/** A colour as #rrggbb: the browser's own picker beside the text. Half-typed text stays in the field until it is a colour. */
function ColorInput({
  id,
  value,
  onChange,
  disabled,
  invalid,
  describedBy,
  labelledBy,
}: ComponentProps<InspectorKit['ColorInput']>) {
  const [text, setText] = useState(value ?? '');
  useEffect(() => setText(value ?? ''), [value]);
  return (
    <span className="flex min-w-0 items-center gap-1.5">
      <input
        type="color"
        tabIndex={-1}
        aria-hidden="true"
        value={/^#[0-9a-f]{6}$/i.test(text) ? text : '#000000'}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value.toLowerCase())}
        className="size-8 shrink-0 cursor-pointer rounded-md border-0 bg-transparent p-0 pointer-coarse:size-11"
      />
      <Input
        id={id}
        value={text}
        placeholder="#rrggbb"
        spellCheck={false}
        disabled={disabled}
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        aria-labelledby={labelledBy}
        className={cn('min-w-0 flex-1', inspectorCompact)}
        onChange={(event) => {
          const next = event.target.value.trim();
          setText(next);
          if (next === '') onChange(null);
          else if (/^#[0-9a-f]{6}$/i.test(next)) onChange(next.toLowerCase());
        }}
        onBlur={() => setText(value ?? '')}
      />
    </span>
  );
}

export const standardInspectorKit: InspectorKit = {
  Input: ({ invalid, className, ...props }) => (
    <Input
      {...props}
      aria-invalid={invalid || props['aria-invalid'] || undefined}
      className={cn(inspectorCompact, className)}
    />
  ),
  Textarea: ({ invalid, className, ...props }) => (
    <Textarea
      {...props}
      aria-invalid={invalid || props['aria-invalid'] || undefined}
      className={cn(
        'min-h-16 px-2 py-1.5 text-xs leading-5 md:text-xs',
        inspectorFilled,
        className,
      )}
    />
  ),
  Switch: ({ id, checked, onCheckedChange, disabled, describedBy }) => (
    <Switch
      id={id}
      checked={checked}
      disabled={disabled}
      aria-describedby={describedBy}
      onCheckedChange={onCheckedChange}
    />
  ),
  Select: ({ id, value, onChange, options, disabled, placeholder, describedBy, invalid }) => (
    <Select value={value ?? ''} disabled={disabled} onValueChange={onChange}>
      <SelectTrigger
        id={id}
        size="sm"
        aria-describedby={describedBy}
        aria-invalid={invalid || undefined}
        className={inspectorSelect}
      >
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent>
        <SelectGroup>
          {options.map((option) => (
            <SelectItem
              key={option.value}
              value={option.value}
              disabled={option.disabled}
              className="text-xs"
            >
              {option.label}
            </SelectItem>
          ))}
        </SelectGroup>
      </SelectContent>
    </Select>
  ),
  // Choice icons by Reicon name (ChoiceDescriptor.icon); add a name here when a descriptor needs a new one.
  iconOf: (name) => {
    const Icon = choiceIcons[name];
    return Icon ? <Icon aria-hidden="true" /> : null;
  },
  Segmented: ({ value, onChange, options, labelledBy, describedBy, disabled, iconOnly }) => (
    // Never wraps: choices with icons show only their icons (label as tooltip and for screen readers) until the panel is wide.
    <Segmented
      value={value ?? ''}
      onChange={onChange}
      options={options}
      labelledBy={labelledBy}
      describedBy={describedBy}
      disabled={disabled}
      iconOnly={iconOnly}
      compact={!iconOnly && options.every((option) => Boolean(option.icon))}
      // Icons shrink to fit one row; words never get cut – in a narrow panel they wrap onto a second row instead.
      className={cn(
        'w-full',
        iconOnly || options.every((option) => Boolean(option.icon))
          ? 'flex-nowrap'
          : 'flex-wrap [&_[data-slot=segmented-item]]:shrink-0',
      )}
    />
  ),
  NumberInput: ({
    id,
    value,
    onChange,
    min,
    max,
    step,
    prefix,
    suffix,
    disabled,
    invalid,
    describedBy,
    placeholder,
  }) => (
    <span className="flex min-w-0 items-center gap-1.5">
      {prefix && <span className="shrink-0 text-xs text-muted-foreground">{prefix}</span>}
      <Input
        id={id}
        type="number"
        value={value ?? ''}
        min={min}
        max={max}
        step={step ?? 'any'}
        disabled={disabled}
        placeholder={placeholder}
        aria-describedby={describedBy}
        aria-invalid={invalid || undefined}
        className={cn('min-w-0 flex-1', inspectorCompact)}
        onChange={(event) =>
          onChange(event.target.value === '' ? null : Number(event.target.value))
        }
      />
      {suffix && (
        <span aria-hidden="true" className="shrink-0 text-xs text-muted-foreground">
          {suffix}
        </span>
      )}
    </span>
  ),
  ColorInput,
  DateInput: ({ id, value, onChange, min, max, disabled, describedBy, invalid }) => (
    <Input
      id={id}
      type="date"
      value={value ?? ''}
      min={min}
      max={max}
      disabled={disabled}
      aria-describedby={describedBy}
      aria-invalid={invalid || undefined}
      className={cn('w-full', inspectorCompact)}
      onChange={(event) => onChange(event.target.value || null)}
    />
  ),
  IconButton: ({ label, onClick, disabled, children, className }) => (
    <Button
      type="button"
      variant="ghost"
      size="icon-sm"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
      className={cn('shrink-0 text-muted-foreground pointer-coarse:size-11', className)}
    >
      {children}
    </Button>
  ),
  Button: ({ onClick, disabled, children, className }) => (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      disabled={disabled}
      onClick={onClick}
      className={cn('h-7 px-2 text-xs', className)}
    >
      {children}
    </Button>
  ),
  Help: ({ label, children }) => <HelpHint label={label}>{children}</HelpHint>,
  // A neutral note in the panel is a quiet one-line banner (smaller type and padding), not a full message box.
  Message: ({ tone, title, children, action }) => (
    <AlertMessage
      tone={tone}
      title={title}
      action={action}
      className={
        tone === 'neutral'
          ? 'gap-y-0 px-3 py-2 has-[>svg]:gap-x-2 [&>svg]:size-3.5! [&>svg]:translate-y-px [&_[data-slot=alert-description]]:text-xs [&_[data-slot=alert-description]_p]:leading-4'
          : undefined
      }
    >
      {children}
    </AlertMessage>
  ),
  Tooltip: ({ content, children }) => (
    <Tooltip>
      <TooltipTrigger asChild>{children}</TooltipTrigger>
      <TooltipContent className="max-w-xs text-pretty">{content}</TooltipContent>
    </Tooltip>
  ),
  icons: {
    reset: RotateLeft,
    lock: Lock,
    chevronDown: ChevronDown,
    chevronRight: ChevronRight,
    add: Plus,
    remove: Trash4,
    up: ArrowUp,
    down: ArrowDown,
    search: SearchNormal,
  },
};

/**
 * The Inspector with a kit, the interface language and the registry the plugin `property-inspector` fills from
 * every plugin's files (service `property-inspector.registry`). Every Inspector inside reports the object it shows
 * to the service `property-inspector.open`; `detached` keeps one out of that list (a preview, a dialog of its own).
 */
export function StandardInspectorProvider({
  registry,
  bindings,
  kit = standardInspectorKit,
  translate,
  locale = 'en',
  detached = false,
  children,
}: {
  registry?: InspectorRegistry;
  bindings?: EditorBindings;
  kit?: InspectorKit;
  translate?: InspectorSay;
  locale?: string;
  detached?: boolean;
  children: ReactNode;
}) {
  const installed = useService('property-inspector.registry') as InspectorRegistry | undefined;
  const open = useService('property-inspector.open') as OpenInspectors | undefined;
  return (
    <InspectorProvider
      registry={registry ?? installed}
      kit={kit}
      bindings={bindings}
      translate={translate}
      open={detached ? null : (open ?? null)}
      propertyTools={detached ? null : PropertyTools}
      locale={locale}
    >
      {children}
    </InspectorProvider>
  );
}

/** Other plugins' tools for one property (slot `property-inspector.property-tools`), as small icon buttons; nothing without them. */
function PropertyTools(payload: PropertyToolContext) {
  const slot = useSlot('property-inspector.property-tools', { payload });
  return slot.items.map((item) => (
    <Action key={item.key} id={item.action}>
      {(control) => {
        const Icon = control.icon;
        return (
          <Button
            {...control.props()}
            data-slot="button"
            type="button"
            variant="ghost"
            size={Icon ? 'icon-xs' : 'xs'}
            aria-label={Icon ? `${control.title}: ${payload.label}` : undefined}
            title={control.tooltip ?? control.title}
            className="size-6 text-muted-foreground hover:text-foreground [&_svg]:size-3.5"
          >
            {Icon ? <Icon aria-hidden="true" /> : control.title}
          </Button>
        );
      }}
    </Action>
  ));
}
