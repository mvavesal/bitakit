'use client';
import { useId, type ComponentType, type ReactNode } from 'react';
import { Field, FieldContent, FieldDescription, FieldLabel, FieldTitle } from './field.js';
import { RadioGroup, RadioGroupItem } from './radio-group.js';

export type Choice<V extends string> = {
  value: V;
  label: string;
  description?: string;
  icon?: ComponentType<{ className?: string }>;
  disabled?: boolean;
  /** Extra content under the description (e.g. what a key kind may do); cards only. */
  details?: ReactNode;
};

/**
 * One choice from a few: the RadioGroup inside Field, FieldLabel, FieldTitle and
 * FieldDescription, so radius, borders, selection tint and dark mode come from the theme. `list` shows radio rows, `cards`
 * the kit's choice cards (radio at the trailing edge, side by side from sm up). Arrow keys move between the options.
 */
export function ChoiceList<V extends string>({
  label,
  value,
  options,
  onChange,
  variant = 'list',
  stacked = false,
  disabled,
  className = '',
  describedBy,
}: {
  /** Names the group for assistive technology. */
  label: string;
  value: V;
  options: readonly Choice<V>[];
  onChange(value: V): void;
  variant?: 'list' | 'cards';
  disabled?: boolean;
  className?: string;
  describedBy?: string;
  /** Cards one per row at every width (choices whose details need the width). */
  stacked?: boolean;
}) {
  const id = useId();
  const cards = variant === 'cards';
  return (
    <RadioGroup
      aria-label={label}
      aria-describedby={describedBy}
      value={value}
      disabled={disabled}
      onValueChange={(next) => onChange(next as V)}
      className={
        cards && !stacked
          ? `sm:grid-cols-[repeat(auto-fit,minmax(min(100%,12rem),1fr))] ${className}`
          : className
      }
    >
      {options.map((option) => {
        const itemId = `${id}-${option.value}`;
        const Icon = option.icon;
        const off = disabled || option.disabled;
        const control = (
          <RadioGroupItem
            id={itemId}
            value={option.value}
            disabled={option.disabled}
            aria-describedby={option.description ? `${itemId}-description` : undefined}
          />
        );
        const content = (
          <FieldContent>
            {Icon && <Icon aria-hidden="true" className="size-5 shrink-0 text-muted-foreground" />}
            {cards ? (
              <FieldTitle>{option.label}</FieldTitle>
            ) : (
              <FieldLabel htmlFor={itemId}>{option.label}</FieldLabel>
            )}
            {option.description && (
              <FieldDescription id={`${itemId}-description`}>{option.description}</FieldDescription>
            )}
            {cards && option.details}
          </FieldContent>
        );
        const item = (
          <Field
            orientation="horizontal"
            data-checked={option.value === value || undefined}
            data-disabled={off || undefined}
          >
            {!cards && control}
            {content}
            {cards && control}
          </Field>
        );
        return cards ? (
          <FieldLabel key={option.value} htmlFor={itemId}>
            {item}
          </FieldLabel>
        ) : (
          <div key={option.value}>{item}</div>
        );
      })}
    </RadioGroup>
  );
}
