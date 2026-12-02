'use client';
import { debounce, useQueryStates } from 'nuqs';
import {
  Button,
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

type ListKey = 'kind' | 'category' | 'contains';

/**
 * A list's filters. They live only in the URL, so links and the back button keep the selection.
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
  const toggle = (key: ListKey, id: string, on: boolean) =>
    setFilters({
      [key]: on ? [...filters[key], id] : filters[key].filter((value) => value !== id),
    });
  const active =
    filters.q !== '' ||
    filters.scope !== 'all' ||
    filters.kind.length + filters.category.length + filters.contains.length > 0;
  const scopeLabels: Record<(typeof scopes)[number], string> = {
    all: 'Everything',
    product: facets.scope[0]?.label ?? 'For this product',
    general: facets.scope[1]?.label ?? 'For every BitaKit app',
  };
  const scopeCounts: Partial<Record<(typeof scopes)[number], number>> = Object.fromEntries(
    facets.scope.map((facet) => [facet.id, facet.count]),
  );

  return (
    <FieldGroup>
      <Field>
        <FieldLabel htmlFor="catalog-search">Search</FieldLabel>
        <Input
          id="catalog-search"
          type="search"
          value={filters.q}
          placeholder="Name, kind or contents"
          onChange={(event) =>
            setFilters(
              { q: event.target.value },
              { limitUrlUpdates: event.target.value ? debounce(300) : undefined },
            )
          }
        />
      </Field>
      <FieldSet>
        <FieldLegend variant="label">Works with</FieldLegend>
        <RadioGroup
          value={filters.scope}
          onValueChange={(value) => setFilters({ scope: value as (typeof scopes)[number] })}
        >
          {scopes.map((scope) => (
            <Field key={scope} orientation="horizontal">
              <RadioGroupItem value={scope} id={`catalog-scope-${scope}`} />
              <FieldLabel htmlFor={`catalog-scope-${scope}`}>
                {scopeLabels[scope]}
                {scope !== 'all' && <Count value={scopeCounts[scope] ?? 0} />}
              </FieldLabel>
            </Field>
          ))}
        </RadioGroup>
      </FieldSet>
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
      {active && (
        <Button
          variant="outline"
          onClick={() =>
            setFilters({ q: null, scope: null, kind: null, category: null, contains: null })
          }
        >
          Clear filters
        </Button>
      )}
    </FieldGroup>
  );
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
  selected: string[];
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
      {shown.map((facet) => {
        const id = `catalog-${name}-${facet.id}`;
        return (
          <Field key={facet.id} orientation="horizontal">
            <Checkbox
              id={id}
              checked={selected.includes(facet.id)}
              onCheckedChange={(checked) => onToggle(name, facet.id, checked === true)}
            />
            <FieldLabel htmlFor={id}>
              {facet.label}
              <Count value={facet.count} />
            </FieldLabel>
          </Field>
        );
      })}
    </FieldSet>
  );
}

function Count({ value }: { value: number }) {
  return <span className="text-muted-foreground">{value}</span>;
}
