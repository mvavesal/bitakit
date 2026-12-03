'use client';
import { debounce, useQueryStates } from 'nuqs';
import {
  Checkbox,
  Field,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
  Input,
  RadioGroup,
  RadioGroupItem,
} from '@bitakit/ui/components';
import { filterParsers, scopes } from '../../filters.js';
import type { Facet, ItemsView } from '../../catalog-views.js';

type ListKey = 'installWay' | 'kind' | 'category' | 'contains';

/**
 * A list's facet filters, for a side column. They live only in the URL, so links and the back
 * button keep the selection; `SearchField` and `useActiveFilters` share the same URL keys.
 * `shallow: false` (the marketplace site) renders the list again on the server; an app's page
 * keeps them shallow and loads the list itself when they change.
 */
export function Filters({
  facets,
  shallow = false,
}: {
  facets: ItemsView['facets'];
  shallow?: boolean;
}) {
  const [filters, setFilters] = useQueryStates(filterParsers, { shallow });
  const toggle = (key: ListKey, id: string, on: boolean) => {
    const values: readonly string[] = filters[key];
    setFilters({ [key]: on ? [...values, id] : values.filter((value) => value !== id) });
  };
  const scopeLabels: Record<(typeof scopes)[number], string> = {
    all: 'Everything',
    product: facets.scope[0]?.label ?? 'For this product',
    general: facets.scope[1]?.label ?? 'For every BitaKit app',
  };
  const scopeCounts: Record<string, number> = Object.fromEntries(
    facets.scope.map((facet) => [facet.id, facet.count]),
  );
  scopeCounts.all = facets.scope.reduce((total, facet) => total + facet.count, 0);

  return (
    <FieldGroup>
      <FieldSet>
        <FieldLegend variant="label">Works with</FieldLegend>
        <RadioGroup
          value={filters.scope}
          onValueChange={(value) => setFilters({ scope: value as (typeof scopes)[number] })}
        >
          {scopes.map((scope) => (
            <Field key={scope} orientation="horizontal">
              <RadioGroupItem value={scope} id={`catalog-scope-${scope}`} />
              <FieldLabel htmlFor={`catalog-scope-${scope}`} className="font-normal">
                {scopeLabels[scope]}
                <Count value={scopeCounts[scope] ?? 0} />
              </FieldLabel>
            </Field>
          ))}
        </RadioGroup>
      </FieldSet>
      <Choices
        legend="Type"
        name="installWay"
        facets={facets.installWays ?? []}
        selected={filters.installWay}
        onToggle={toggle}
      />
      <Choices
        legend="Kind"
        name="kind"
        facets={facets.kinds}
        selected={filters.kind}
        onToggle={toggle}
      />
      <Choices
        legend="Category"
        name="category"
        facets={facets.categories}
        selected={filters.category}
        onToggle={toggle}
      />
      <Choices
        legend="Contains"
        name="contains"
        facets={facets.contains}
        selected={filters.contains}
        onToggle={toggle}
      />
    </FieldGroup>
  );
}

/** The list's search box; the text lives in the URL (`q`) like the other filters. */
export function SearchField({
  shallow = false,
  className,
}: {
  shallow?: boolean;
  className?: string;
}) {
  const [{ q }, setFilters] = useQueryStates({ q: filterParsers.q }, { shallow });
  return (
    <Input
      type="search"
      aria-label="Search the marketplace"
      placeholder="Search by name, kind or contents"
      value={q}
      className={className}
      onChange={(event) =>
        setFilters(
          { q: event.target.value },
          { limitUrlUpdates: event.target.value ? debounce(300) : undefined },
        )
      }
    />
  );
}

/** Whether any filter or search narrows the list, and a way to drop them all. */
export function useActiveFilters(shallow = false) {
  const [filters, setFilters] = useQueryStates(filterParsers, { shallow });
  const active =
    filters.q !== '' ||
    filters.scope !== 'all' ||
    filters.installWay.length +
      filters.kind.length +
      filters.category.length +
      filters.contains.length >
      0;
  const clear = () =>
    setFilters({
      q: null,
      scope: null,
      installWay: null,
      kind: null,
      category: null,
      contains: null,
    });
  return { active, clear };
}

function Choices({
  legend,
  name,
  facets,
  selected,
  onToggle,
}: {
  legend: string;
  name: ListKey;
  facets: Facet[];
  selected: readonly string[];
  onToggle: (key: ListKey, id: string, on: boolean) => void;
}) {
  // A selected value stays visible even when the other filters leave it no items.
  const shown = [
    ...facets,
    ...selected
      .filter((id) => !facets.some((facet) => facet.id === id))
      .map((id) => ({ id, label: id, count: 0 })),
  ];
  if (!shown.length) return null;
  return (
    <FieldSet>
      <FieldLegend variant="label">{legend}</FieldLegend>
      <FieldGroup data-slot="checkbox-group">
        {shown.map((facet) => {
          const id = `catalog-${name}-${facet.id}`;
          return (
            <Field key={facet.id} orientation="horizontal">
              <Checkbox
                id={id}
                checked={selected.includes(facet.id)}
                onCheckedChange={(checked) => onToggle(name, facet.id, checked === true)}
              />
              <FieldLabel htmlFor={id} className="font-normal">
                {facet.label}
                <Count value={facet.count} />
              </FieldLabel>
            </Field>
          );
        })}
      </FieldGroup>
    </FieldSet>
  );
}

function Count({ value }: { value: number }) {
  return <span className="ms-auto text-muted-foreground tabular-nums">{value}</span>;
}
