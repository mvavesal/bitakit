'use client';
import type { DescribedField } from '@bitakit/core';
import { useTranslation } from '../../hooks/use-translation.js';
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from './field.js';
import { Input } from './input.js';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './select.js';
import { Switch } from './switch.js';
import { Textarea } from './textarea.js';

// The form of a plugin's settings (2026-12-11): the fields `describeFields` read from a zod
// object, each with the shared field parts – text, long text, number, a switch or a choice. An
// integration's keys and a workflow step's values use it; nobody writes such a form by hand.

const none = '__none';
const shown = (value: unknown) =>
  typeof value === 'string' ? value : value === undefined || value === null ? '' : String(value);

export type DescribedFieldsProps = {
  fields: readonly DescribedField[];
  values: Readonly<Record<string, unknown>>;
  onChange(key: string, value: unknown): void;
  /** A message per field. */
  errors?: Readonly<Record<string, string | undefined>>;
  /** All fields, or the ones the function names. */
  disabled?: boolean | ((field: DescribedField) => boolean);
  /** Secret fields that already hold a value: they stay empty and say so. */
  kept?: Readonly<Record<string, boolean>>;
  /** Numbers are typed and answered as text, so a value like `{{data.amount}}` fits too. */
  textNumbers?: boolean;
  /** Prefixes the inputs' ids: unique per form on the page. */
  idPrefix: string;
};

/** One field per entry of `fields`, in their order; `other` kinds are left out. */
export function DescribedFields({
  fields,
  values,
  onChange,
  errors = {},
  disabled = false,
  kept = {},
  textNumbers = false,
  idPrefix,
}: DescribedFieldsProps) {
  const say = useTranslation();
  return (
    <FieldGroup>
      {fields
        .filter((field) => field.kind !== 'other')
        .map((field) => {
          const id = `${idPrefix}-${field.key}`;
          const issue = errors[field.key];
          const off = typeof disabled === 'function' ? disabled(field) : disabled;
          const value = values[field.key];
          const description = field.description && (
            <FieldDescription>{field.description}</FieldDescription>
          );
          const error = issue && <FieldError>{issue}</FieldError>;
          if (field.kind === 'switch')
            return (
              <Field key={field.key} orientation="horizontal" data-invalid={!!issue || undefined}>
                <FieldContent>
                  <FieldLabel htmlFor={id}>{field.label}</FieldLabel>
                  {description}
                  {error}
                </FieldContent>
                <Switch
                  id={id}
                  checked={value === true}
                  disabled={off}
                  onCheckedChange={(checked) => onChange(field.key, checked)}
                />
              </Field>
            );
          const numeric = field.kind === 'number' && !textNumbers;
          return (
            <Field key={field.key} data-invalid={!!issue || undefined}>
              <FieldLabel htmlFor={id}>
                {field.optional
                  ? say(
                      'foundationUI.fields.optional',
                      { name: field.label },
                      `${field.label} (optional)`,
                    )
                  : field.label}
              </FieldLabel>
              {field.kind === 'choice' ? (
                <Select
                  value={typeof value === 'string' && value ? value : field.optional ? none : ''}
                  disabled={off}
                  onValueChange={(next) => onChange(field.key, next === none ? undefined : next)}
                >
                  <SelectTrigger id={id} className="w-full" aria-invalid={!!issue || undefined}>
                    <SelectValue
                      placeholder={
                        field.placeholder ?? say('foundationUI.fields.choose', undefined, 'Choose…')
                      }
                    />
                  </SelectTrigger>
                  <SelectContent>
                    {field.optional && (
                      <SelectItem value={none}>
                        {field.placeholder ?? say('foundationUI.fields.none', undefined, 'None')}
                      </SelectItem>
                    )}
                    {field.choices?.map((choice) => (
                      <SelectItem key={choice.value} value={choice.value}>
                        {choice.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ) : field.kind === 'long-text' ? (
                <Textarea
                  id={id}
                  value={shown(value)}
                  placeholder={field.placeholder ?? undefined}
                  aria-invalid={!!issue || undefined}
                  disabled={off}
                  onChange={(event) => onChange(field.key, event.target.value)}
                />
              ) : (
                <Input
                  id={id}
                  type={field.secret ? 'password' : numeric ? 'number' : 'text'}
                  inputMode={field.kind === 'number' ? 'decimal' : undefined}
                  autoComplete="off"
                  spellCheck={false}
                  value={shown(value)}
                  placeholder={
                    kept[field.key]
                      ? say('foundationUI.fields.kept', undefined, 'Saved – leave empty to keep it')
                      : (field.placeholder ?? undefined)
                  }
                  aria-invalid={!!issue || undefined}
                  disabled={off}
                  onChange={(event) =>
                    onChange(
                      field.key,
                      numeric
                        ? event.target.value === ''
                          ? undefined
                          : Number(event.target.value)
                        : event.target.value,
                    )
                  }
                />
              )}
              {description}
              {error}
            </Field>
          );
        })}
    </FieldGroup>
  );
}
