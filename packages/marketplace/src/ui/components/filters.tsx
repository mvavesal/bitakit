'use client';
import { useId } from 'react';
import { debounce, useQueryStates } from 'nuqs';
import SearchIcon from 'reicon-react/icons/Search';
import {
  Badge,
  Checkbox,
  Field,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSeparator,
  FieldSet,
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  RadioGroup,
  RadioGroupItem,
} from '@bitakit/ui/components';
import { filterParsers, installFilters, scopes, statusParser } from '../../filters.js';
import type { Facet, ItemsView } from '../../catalog-views.js';

type ListKey = 'artifact' | 'installWay' | 'kind' | 'category' | 'contains';

/**
 * A list's facet filters, for a side column, one group per filter with a divider between them.
 * In an app, whose list counts its install states (`facets.install`), Status comes first: every
 * item, those installed or those with an update (`status`). They live only in the URL, so links
 * and the back button keep the selection; `SearchField` and `useActiveFilters` share the same URL keys.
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
  const prefix = useId();
  const [filters, setFilters] = useQueryStates({ ...filterParsers, ...statusParser }, { shallow });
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

  const lists: { legend: string; name: ListKey; facets: Facet[] }[] = [
    {
      legend: 'Installation',
      name: 'installWay',
      facets: (facets.installWays ?? []).map((facet) => ({
        ...facet,
        label:
          facet.id === 'build'
            ? 'Developer install'
            : facet.id === 'create'
              ? 'Create an app'
              : 'Instant install',
      })),
    },
    { legend: 'Files', name: 'artifact', facets: facets.artifacts ?? [] },
    { legend: 'Kind', name: 'kind', facets: facets.kinds },
    { legend: 'Category', name: 'category', facets: facets.categories },
    { legend: 'Contains', name: 'contains', facets: facets.contains },
  ];
  const install = facets.install;
  const status = install && (
    <FieldSet key="status">
      <FieldLegend variant="label">Status</FieldLegend>
      <RadioGroup
        value={filters.status ?? 'all'}
        onValueChange={(value) =>
          setFilters({
            status: installFilters.find((filter) => filter === value) ?? null,
          })
        }
      >
        {install.map((facet) => (
          <Field key={facet.id} orientation="horizontal">
            <RadioGroupItem value={facet.id} id={`${prefix}-catalog-status-${facet.id}`} />
            <FieldLabel htmlFor={`${prefix}-catalog-status-${facet.id}`} className="font-normal">
              {facet.label}
              <Count value={facet.count} />
            </FieldLabel>
          </Field>
        ))}
      </RadioGroup>
    </FieldSet>
  );
  const groups = [
    ...(status ? [status] : []),
    <FieldSet key="scope">
      <FieldLegend variant="label">Works with</FieldLegend>
      <RadioGroup
        value={filters.scope}
        onValueChange={(value) => setFilters({ scope: value as (typeof scopes)[number] })}
      >
        {scopes.map((scope) => (
          <Field key={scope} orientation="horizontal">
            <RadioGroupItem value={scope} id={`${prefix}-catalog-scope-${scope}`} />
            <FieldLabel htmlFor={`${prefix}-catalog-scope-${scope}`} className="font-normal">
              {scopeLabels[scope]}
              <Count value={scopeCounts[scope] ?? 0} />
            </FieldLabel>
          </Field>
        ))}
      </RadioGroup>
    </FieldSet>,
    ...lists
      .filter((list) => shownFacets(list.facets, filters[list.name]).length > 0)
      .map((list) => (
        <Choices
          key={list.name}
          legend={list.legend}
          name={list.name}
          facets={list.facets}
          selected={filters[list.name]}
          onToggle={toggle}
        />
      )),
  ];
  return (
    <FieldGroup>
      {groups.flatMap((group, index) =>
        index ? [<FieldSeparator key={`separator-${group.key}`} />, group] : [group],
      )}
    </FieldGroup>
  );
}

/** The list's search box, with a search icon; the text lives in the URL (`q`) like the filters. */
export function SearchField({
  shallow = false,
  className,
}: {
  shallow?: boolean;
  className?: string;
}) {
  const [{ q }, setFilters] = useQueryStates({ q: filterParsers.q }, { shallow });
  return (
    <InputGroup className={className}>
      <InputGroupInput
        type="search"
        aria-label="Search the marketplace"
        placeholder="Search by feature, package or skill"
        value={q}
        onChange={(event) =>
          setFilters(
            { q: event.target.value },
            { limitUrlUpdates: event.target.value ? debounce(300) : undefined },
          )
        }
      />
      <InputGroupAddon>
        <SearchIcon aria-hidden="true" />
      </InputGroupAddon>
    </InputGroup>
  );
}

/**
 * Whether any filter or search narrows the list (`active`; `narrowed` leaves the install status
 * out), the search text (`query`) and install status, and a way to drop them all.
 */
export function useActiveFilters(shallow = false) {
  const [filters, setFilters] = useQueryStates({ ...filterParsers, ...statusParser }, { shallow });
  const narrowed =
    filters.q !== '' ||
    filters.scope !== 'all' ||
    filters.installWay.length +
      filters.artifact.length +
      filters.kind.length +
      filters.category.length +
      filters.contains.length >
      0;
  const active = narrowed || filters.status !== null;
  const clear = () =>
    setFilters({
      q: null,
      scope: null,
      installWay: null,
      artifact: null,
      kind: null,
      category: null,
      contains: null,
      status: null,
    });
  return { active, narrowed, query: filters.q, status: filters.status, clear };
}

/** A filter's entries: its facets, and a selected value even when the others leave it no items. */
const shownFacets = (facets: readonly Facet[], selected: readonly string[]): Facet[] => [
  ...facets,
  ...selected
    .filter((id) => !facets.some((facet) => facet.id === id))
    .map((id) => ({ id, label: id, count: 0 })),
];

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
  const prefix = useId();
  const shown = shownFacets(facets, selected);
  if (!shown.length) return null;
  return (
    <FieldSet>
      <FieldLegend variant="label">{legend}</FieldLegend>
      <FieldGroup data-slot="checkbox-group">
        {shown.map((facet) => {
          const id = `${prefix}-catalog-${name}-${facet.id}`;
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

/** A facet's item count: the standard secondary `Badge`, at the row's end. */
function Count({ value }: { value: number }) {
  return (
    <Badge variant="secondary" className="ms-auto tabular-nums">
      {value}
    </Badge>
  );
}
