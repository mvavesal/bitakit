'use client';
import type {
  ComponentType,
  InputHTMLAttributes,
  ReactElement,
  ReactNode,
  TextareaHTMLAttributes,
} from 'react';

/**
 * The host's building blocks. The Inspector never imports an app's components: an application hands in its own inputs,
 * switches, segmented control, date picker, help and message box (KnightCMS: src/components/ui/property-inspector.tsx),
 * so the Inspector looks and behaves like the rest of the app. `plainKit` is a dependency-free fallback.
 */
export type InspectorKit = {
  Input: ComponentType<InputHTMLAttributes<HTMLInputElement> & { invalid?: boolean }>;
  Textarea: ComponentType<TextareaHTMLAttributes<HTMLTextAreaElement> & { invalid?: boolean }>;
  Switch: ComponentType<{
    id: string;
    checked: boolean;
    onCheckedChange(value: boolean): void;
    disabled?: boolean;
    describedBy?: string;
  }>;
  Select: ComponentType<{
    id: string;
    value: string | null;
    onChange(value: string): void;
    options: { value: string; label: string; disabled?: boolean }[];
    disabled?: boolean;
    placeholder?: string;
    describedBy?: string;
    invalid?: boolean;
  }>;
  Segmented: ComponentType<{
    value: string | null;
    onChange(value: string): void;
    options: {
      value: string;
      label: string;
      icon?: ReactNode;
      disabled?: boolean;
      hint?: string;
    }[];
    labelledBy: string;
    describedBy?: string;
    disabled?: boolean;
    iconOnly?: boolean;
  }>;
  /** A number with stepper and scrub (drag on `prefix` or the scrub label to change it). Typed values out of range stay as typed
   * (the frame shows the rule); stepping stays inside min/max. `null` = empty. */
  NumberInput: ComponentType<{
    id: string;
    value: number | null;
    onChange(value: number | null): void;
    min?: number;
    max?: number;
    step?: number;
    integer?: boolean;
    prefix?: ReactNode;
    suffix?: string;
    scrubLabel: string;
    locale: string;
    disabled?: boolean;
    invalid?: boolean;
    describedBy?: string;
    placeholder?: string;
  }>;
  /** A colour as #rrggbb text with a picker. */
  ColorInput: ComponentType<{
    id: string;
    value: string | null;
    onChange(value: string | null): void;
    disabled?: boolean;
    invalid?: boolean;
    describedBy?: string;
    labelledBy?: string;
  }>;
  DateInput: ComponentType<{
    id: string;
    value: string | null;
    onChange(value: string | null): void;
    min?: string;
    max?: string;
    disabled?: boolean;
    describedBy?: string;
    invalid?: boolean;
  }>;
  IconButton: ComponentType<{
    label: string;
    onClick(): void;
    disabled?: boolean;
    children: ReactNode;
    className?: string;
  }>;
  Button: ComponentType<{
    onClick(): void;
    disabled?: boolean;
    children: ReactNode;
    className?: string;
  }>;
  /** Help on demand (a small "i" with a tooltip). */
  Help: ComponentType<{ label: string; children: ReactNode }>;
  /** The one message box (errors, warnings, notes). */
  Message: ComponentType<{
    tone: 'error' | 'warning' | 'info' | 'neutral';
    title?: ReactNode;
    children: ReactNode;
    action?: ReactNode;
  }>;
  /** A tooltip around one focusable element (e.g. the lock of a read-only property). */
  Tooltip: ComponentType<{ content: ReactNode; children: ReactElement }>;
  icons: Record<
    'reset' | 'lock' | 'chevronDown' | 'chevronRight' | 'add' | 'remove' | 'up' | 'down' | 'search',
    ComponentType<{ className?: string; 'aria-hidden'?: boolean | 'true' }>
  >;
  /** Optional: the host's icon for a choice's `icon` name (ChoiceDescriptor.icon); unknown names or no resolver show none. */
  iconOf?(name: string): ReactNode;
};

const field =
  'h-8 w-full min-w-0 rounded-md border border-input bg-transparent px-2 text-xs outline-none focus-visible:ring-2 focus-visible:ring-ring/50 aria-invalid:border-destructive disabled:opacity-50';
const Glyph = (text: string) =>
  function Icon({ className }: { className?: string }) {
    return (
      <span aria-hidden="true" className={className}>
        {text}
      </span>
    );
  };

/** Plain HTML controls for hosts without a kit of their own (tests, other apps). */
export const plainKit: InspectorKit = {
  Input: ({ invalid, className, ...props }) => (
    <input
      {...props}
      aria-invalid={invalid || props['aria-invalid'] || undefined}
      className={`${field} ${className ?? ''}`}
    />
  ),
  Textarea: ({ invalid, className, ...props }) => (
    <textarea
      {...props}
      aria-invalid={invalid || props['aria-invalid'] || undefined}
      className={`${field} h-auto min-h-16 py-1.5 ${className ?? ''}`}
    />
  ),
  Switch: ({ id, checked, onCheckedChange, disabled, describedBy }) => (
    <input
      id={id}
      type="checkbox"
      role="switch"
      checked={checked}
      disabled={disabled}
      aria-describedby={describedBy}
      onChange={(event) => onCheckedChange(event.target.checked)}
    />
  ),
  Select: ({ id, value, onChange, options, disabled, placeholder, describedBy, invalid }) => (
    <select
      id={id}
      value={value ?? ''}
      disabled={disabled}
      aria-describedby={describedBy}
      aria-invalid={invalid || undefined}
      className={field}
      onChange={(event) => onChange(event.target.value)}
    >
      {value === null && (
        <option value="" disabled>
          {placeholder}
        </option>
      )}
      {options.map((option) => (
        <option key={option.value} value={option.value} disabled={option.disabled}>
          {option.label}
        </option>
      ))}
    </select>
  ),
  Segmented: ({ value, onChange, options, labelledBy, describedBy, disabled }) => (
    <div
      role="group"
      aria-labelledby={labelledBy}
      aria-describedby={describedBy}
      className="inline-flex gap-0.5 rounded-md bg-muted p-0.5"
    >
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={option.value === value}
          disabled={disabled}
          onClick={() => onChange(option.value)}
          className="rounded px-2 text-xs aria-pressed:bg-background"
        >
          {option.icon}
          {option.label}
        </button>
      ))}
    </div>
  ),
  NumberInput: ({
    id,
    value,
    onChange,
    min,
    max,
    step,
    disabled,
    invalid,
    describedBy,
    placeholder,
    prefix,
  }) => (
    <span className="flex items-center gap-1">
      {prefix}
      <input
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
        className={field}
        onChange={(event) =>
          onChange(event.target.value === '' ? null : Number(event.target.value))
        }
      />
    </span>
  ),
  ColorInput: ({ id, value, onChange, disabled, describedBy }) => (
    <input
      id={id}
      type="color"
      value={value ?? '#000000'}
      disabled={disabled}
      aria-describedby={describedBy}
      onChange={(event) => onChange(event.target.value)}
    />
  ),
  DateInput: ({ id, value, onChange, min, max, disabled, describedBy, invalid }) => (
    <input
      id={id}
      type="date"
      value={value ?? ''}
      min={min}
      max={max}
      disabled={disabled}
      aria-describedby={describedBy}
      aria-invalid={invalid || undefined}
      className={field}
      onChange={(event) => onChange(event.target.value || null)}
    />
  ),
  IconButton: ({ label, onClick, disabled, children, className }) => (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
      className={`inline-flex size-7 items-center justify-center rounded-md ${className ?? ''}`}
    >
      {children}
    </button>
  ),
  Button: ({ onClick, disabled, children, className }) => (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={`inline-flex h-7 items-center gap-1 rounded-md px-2 text-xs ${className ?? ''}`}
    >
      {children}
    </button>
  ),
  Help: ({ label, children }) => (
    <span title={typeof children === 'string' ? children : label} aria-label={label}>
      ⓘ
    </span>
  ),
  Message: ({ tone, title, children, action }) => (
    <div role={tone === 'error' ? 'alert' : 'status'} className="rounded-md border p-2 text-xs">
      {title && <strong>{title} </strong>}
      {children}
      {action}
    </div>
  ),
  Tooltip: ({ children }) => children,
  icons: {
    reset: Glyph('↺'),
    lock: Glyph('🔒'),
    chevronDown: Glyph('▾'),
    chevronRight: Glyph('›'),
    add: Glyph('+'),
    remove: Glyph('×'),
    up: Glyph('↑'),
    down: Glyph('↓'),
    search: Glyph('⌕'),
  },
};
