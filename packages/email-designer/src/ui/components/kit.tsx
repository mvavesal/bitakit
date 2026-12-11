'use client';
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentProps,
  type ComponentType,
} from 'react';
import Category from 'reicon-react/icons/Category';
import Cursor from 'reicon-react/icons/Cursor';
import Document from 'reicon-react/icons/Document';
import DocumentText from 'reicon-react/icons/DocumentText';
import Image from 'reicon-react/icons/Image';
import Link from 'reicon-react/icons/Link';
import ListCheck from 'reicon-react/icons/ListCheck';
import Minus from 'reicon-react/icons/Minus';
import Repeat from 'reicon-react/icons/Repeat';
import RowHorizontal from 'reicon-react/icons/RowHorizontal';
import SliderHorizontal from 'reicon-react/icons/SliderHorizontal';
import Sms from 'reicon-react/icons/Sms';
import Text from 'reicon-react/icons/Text';
import TextBlock from 'reicon-react/icons/TextBlock';
import Tuning from 'reicon-react/icons/Tuning';
import { useService } from '@bitakit/ui';
import {
  AlertMessage,
  Button,
  Checkbox,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  Field,
  FieldLabel,
  Input,
  Popover,
  PopoverContent,
  PopoverTrigger,
  Segmented,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Textarea,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
  cardSurface,
} from '@bitakit/ui/components';
import {
  DesignerFloatingToolbar,
  DesignerFrame,
  DesignerInsertButton,
  DesignerPropertyHead,
  DesignerPropertyPanel,
  SelectionFrame,
  Sortable,
  SortableItem,
  SortableItemHandle,
  useDesignerProperties,
} from '@bitakit/ui/designer';
import { defineInspector, type ObjectSchema } from '@bitakit/property-inspector';
import {
  InspectorSectionHeading,
  PropertyInspector,
  useBoundInspector,
} from '@bitakit/property-inspector/react';
import { emailZones, variableReferences, type EmailZone } from '../../index.js';
import type { DesignerKit } from '../../react.js';
import type { EmailsApi } from '../../services/emails.js';
import { emailDesignerSay as say } from '../../texts.js';

// The email designer drawn with BitaKit's own parts: the shared designer frame (`@bitakit/ui/designer`), the
// standard controls and the Property Inspector. An app with parts of its own (a media library, its languages)
// spreads this kit and replaces those entries.

type Icon = ComponentType<{ 'aria-hidden'?: boolean | 'true'; className?: string }>;
/** The icons the standard blocks name; another name shows the general one. */
const icons: Record<string, Icon> = {
  Category,
  Cursor,
  Document,
  DocumentText,
  Image,
  Link,
  ListCheck,
  Minus,
  Repeat,
  RowHorizontal,
  SliderHorizontal,
  Sms,
  Text,
  TextBlock,
};
function BlockIcon({ name }: { name?: string }) {
  const Shown = (name && icons[name]) || Category;
  return <Shown aria-hidden="true" className="size-4" />;
}

const Dragging = createContext(false);
/** A block or an area keeps its toolbar while the block picker opened from it is open. */
const Picking = createContext<(open: boolean) => void>(() => undefined);

function Canvas({ blocks, selected, onChange, children }: ComponentProps<DesignerKit['Sortable']>) {
  const root = useRef<HTMLDivElement>(null);
  const [dragging, setDragging] = useState(false);
  return (
    <Dragging.Provider value={dragging}>
      <div ref={root} className="relative">
        <Sortable
          value={blocks}
          getItemValue={(block) => block.id}
          onValueChange={onChange}
          onDragStart={() => setDragging(true)}
          onDragEnd={() => setDragging(false)}
          onDragCancel={() => setDragging(false)}
        >
          {children}
        </Sortable>
        <SelectionFrame
          kind={dragging || !selected ? null : 'field'}
          locate={() =>
            Array.from(
              root.current?.querySelectorAll<HTMLElement>('[data-email-block]') ?? [],
            ).find((node) => node.dataset.emailBlock === selected) ?? null
          }
        />
      </div>
    </Dragging.Provider>
  );
}

/** Whether the pointer is over it, it has the focus or a picker opened from it is open: then its toolbar shows. */
function useToolbar(selected: boolean) {
  const [picking, setPicking] = useState(false);
  const [hover, setHover] = useState(false);
  const [focused, setFocused] = useState(false);
  const dragging = useContext(Dragging);
  return {
    shown: !dragging && (selected || hover || focused || picking),
    held: selected || focused || picking,
    setPicking,
    handlers: {
      onPointerEnter: (event: React.PointerEvent) => {
        if (event.pointerType === 'mouse') setHover(true);
      },
      onPointerLeave: () => setHover(false),
      onFocusCapture: () => setFocused(true),
      onBlurCapture: (event: React.FocusEvent) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false);
      },
    },
  };
}

function CanvasBlock({
  id,
  selected,
  label,
  tools,
  children,
}: ComponentProps<DesignerKit['Block']>) {
  const toolbar = useToolbar(selected);
  // A block that becomes the selected one comes into view; one that is already visible does not move.
  const frame = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (selected)
      frame.current?.scrollIntoView({
        block: 'nearest',
        behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
      });
  }, [selected]);
  return (
    <Picking.Provider value={toolbar.setPicking}>
      <div
        ref={frame}
        data-email-block={id}
        data-selected={selected}
        className="cms-email-block group/block"
        {...toolbar.handlers}
      >
        {children}
        {/* `tools` null (a linked header or footer): selectable, but its steps are in the area's bar. */}
        {toolbar.shown && tools !== null && (
          <DesignerFloatingToolbar
            label={label}
            className={
              toolbar.held
                ? ''
                : 'pointer-events-none opacity-0 group-hover/block:pointer-events-auto group-hover/block:opacity-100'
            }
          >
            {tools}
          </DesignerFloatingToolbar>
        )}
      </div>
    </Picking.Provider>
  );
}

/** A header, body or footer area: its steps in the same floating toolbar a block has. */
function CanvasArea({ label, selected, tools, children }: ComponentProps<DesignerKit['Area']>) {
  const toolbar = useToolbar(selected);
  return (
    <Picking.Provider value={toolbar.setPicking}>
      <div className="relative" {...toolbar.handlers}>
        {children}
        {toolbar.shown && <DesignerFloatingToolbar label={label}>{tools}</DesignerFloatingToolbar>}
      </div>
    </Picking.Provider>
  );
}

function Disclosure({ title, children }: ComponentProps<DesignerKit['Disclosure']>) {
  const [open, setOpen] = useState(false);
  return (
    <section aria-label={title} className="border-t-(length:--border-width)">
      <InspectorSectionHeading
        title={title}
        open={open}
        onToggle={() => setOpen((value) => !value)}
      />
      {open && <div className="cms-email-variables">{children}</div>}
    </section>
  );
}

/** The blocks to add, by group, with a search; opened from the button the canvas hands in. */
function Picker({
  items,
  onPick,
  full,
  say: text,
  children,
}: ComponentProps<DesignerKit['Picker']>) {
  const picking = useContext(Picking);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const change = (next: boolean) => {
    setOpen(next);
    picking(next);
    if (!next) setQuery('');
  };
  const wanted = query.trim().toLowerCase();
  const shown = items.filter(
    (item) => !wanted || `${item.title} ${item.description}`.toLowerCase().includes(wanted),
  );
  const groups = [...new Set(shown.map((item) => item.group))];
  return (
    <Popover open={open} onOpenChange={change}>
      <PopoverTrigger asChild>{children}</PopoverTrigger>
      <PopoverContent
        align="start"
        className="flex max-h-96 w-80 max-w-[calc(100vw-2rem)] flex-col gap-2 overflow-hidden p-2"
      >
        {full ? (
          <AlertMessage tone="warning">{text('blockLimit')}</AlertMessage>
        ) : (
          <>
            <Input
              autoFocus
              type="search"
              value={query}
              placeholder={text('searchBlocks')}
              aria-label={text('searchBlocks')}
              onChange={(event) => setQuery(event.target.value)}
            />
            <div className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto">
              {shown.length === 0 && (
                <p className="px-2 py-3 text-sm text-muted-foreground">{text('noBlocks')}</p>
              )}
              {groups.map((group) => (
                <div key={group} role="group" aria-label={group} className="flex flex-col">
                  <p className="px-2 pt-1 pb-0.5 text-xs font-medium text-muted-foreground">
                    {group}
                  </p>
                  {shown
                    .filter((item) => item.group === group)
                    .map((item) => (
                      <Button
                        key={item.id}
                        type="button"
                        variant="ghost"
                        className="h-auto w-full justify-start gap-3 px-2 py-1.5 text-left"
                        onClick={() => {
                          onPick(item.id);
                          change(false);
                        }}
                      >
                        <span className="flex size-7 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground">
                          <BlockIcon name={item.icon} />
                        </span>
                        <span className="flex min-w-0 flex-col">
                          <span className="truncate text-sm font-medium">{item.title}</span>
                          <span className="truncate text-xs font-normal text-muted-foreground">
                            {item.description}
                          </span>
                        </span>
                      </Button>
                    ))}
                </div>
              ))}
            </div>
          </>
        )}
      </PopoverContent>
    </Popover>
  );
}

/** Which language is being edited; a language the email does not have yet starts as a copy or empty. */
function Languages({
  value,
  options,
  created,
  demo,
  onChange,
}: ComponentProps<DesignerKit['Languages']>) {
  const [pending, setPending] = useState('');
  const choose = (copy: boolean) => {
    onChange(pending, copy);
    setPending('');
  };
  return (
    <section
      className="flex min-w-0 flex-col gap-2 border-b-(length:--border-width) p-3"
      aria-label={say('languages')}
    >
      <Field>
        <FieldLabel htmlFor="email-designer-language">{say('editingLanguage')}</FieldLabel>
        <Select
          value={pending || value}
          onValueChange={(next) => {
            if (!created.includes(next)) return setPending(next);
            setPending('');
            onChange(next);
          }}
        >
          <SelectTrigger id="email-designer-language" size="sm" className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {options.map((option) => (
              <SelectItem key={option.value} value={option.value}>
                {created.includes(option.value)
                  ? option.label
                  : `${option.label} – ${say('languageMissing')}`}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>
      {pending && (
        <div className="flex min-w-0 flex-col gap-1">
          <Button size="sm" onClick={() => choose(true)}>
            {say('languageCopy')}
          </Button>
          <Button size="sm" variant="ghost" onClick={() => choose(false)}>
            {say('languageEmpty')}
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setPending('')}>
            {say('componentCancel')}
          </Button>
        </div>
      )}
      {demo && <AlertMessage tone="neutral">{say('languageDemo')}</AlertMessage>}
    </section>
  );
}

const zoneText = { header: 'zoneHeader', body: 'zoneBody', footer: 'zoneFooter' } as const;
/** Name, description and where it can be used, for a block or an area kept as a component. */
function SaveComponent({
  initialName,
  initialIcon,
  initialAreas,
  onCancel,
  onSave,
}: ComponentProps<DesignerKit['SaveComponent']>) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [name, setName] = useState(initialName);
  const [description, setDescription] = useState('');
  // Where the component can be used: starts with the area the block was in; at least one stays chosen.
  const [areas, setAreas] = useState<EmailZone[]>(
    initialAreas.length ? initialAreas : [...emailZones],
  );
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onCancel();
      }}
    >
      <DialogContent className="min-w-0">
        <DialogTitle>{say('saveComponent')}</DialogTitle>
        <DialogDescription className="min-w-0 break-words whitespace-normal">
          {say('libraryHint')}
        </DialogDescription>
        <form
          className="flex min-w-0 flex-col gap-4"
          onSubmit={async (event) => {
            event.preventDefault();
            if (!name.trim() || busy) return;
            setBusy(true);
            setFailed(false);
            try {
              await onSave({
                name: name.trim(),
                description: description.trim(),
                icon: initialIcon ?? 'Category',
                areas,
              });
            } catch {
              setFailed(true);
            } finally {
              setBusy(false);
            }
          }}
        >
          <Field>
            <FieldLabel htmlFor="email-component-name">{say('componentName')}</FieldLabel>
            <Input
              id="email-component-name"
              autoFocus
              required
              maxLength={100}
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="email-component-description">
              {say('componentDescription')}
            </FieldLabel>
            <Textarea
              id="email-component-description"
              maxLength={300}
              value={description}
              onChange={(event) => setDescription(event.target.value)}
            />
          </Field>
          <fieldset className="flex min-w-0 flex-col gap-2 text-sm">
            <legend className="mb-2">{say('componentAreas')}</legend>
            <div className="flex flex-wrap gap-x-5 gap-y-2">
              {emailZones.map((zone) => {
                const on = areas.includes(zone);
                return (
                  <label key={zone} className="flex items-center gap-2">
                    <Checkbox
                      checked={on}
                      disabled={on && areas.length === 1}
                      onCheckedChange={(next) =>
                        setAreas(
                          emailZones.filter((item) =>
                            item === zone ? next === true : areas.includes(item),
                          ),
                        )
                      }
                    />
                    {say(zoneText[zone])}
                  </label>
                );
              })}
            </div>
          </fieldset>
          {failed && <AlertMessage tone="error">The component could not be saved.</AlertMessage>}
          <div className="flex flex-wrap justify-end gap-2">
            <Button type="button" variant="ghost" onClick={onCancel}>
              {say('componentCancel')}
            </Button>
            <Button type="submit" disabled={!name.trim() || busy}>
              {say('componentSave')}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function BlockInspector({ block, definition, onChange }: ComponentProps<DesignerKit['Inspector']>) {
  const object = useBoundInspector({
    kind: definition.inspector.objectKind,
    ref: { kind: definition.inspector.objectKind, id: block.id, workspaceId: '' },
    schema: definition.schema,
    values: { ...definition.defaults, ...block.values },
    presentation: definition.inspector,
    writablePaths: Object.keys(definition.schema.properties).map((key) => `/${key}`),
    readOnlyReasons: {},
    notices: [],
    onChange: (values) => onChange({ ...block, values }),
  });
  return <PropertyInspector object={object} />;
}

const documentSchema: ObjectSchema = {
  type: 'object',
  properties: {
    subject: { type: 'string', maxLength: 500 },
    preheader: { type: 'string', maxLength: 500 },
    backgroundColor: { type: 'string', format: 'color', default: '#f4f4f5' },
    paperColor: { type: 'string', format: 'color', default: '#ffffff' },
    paperRadius: { type: 'number', minimum: 0, maximum: 96, default: 0 },
  },
};
const documentPaths = Object.keys(documentSchema.properties).map((key) => `/${key}`);
const documentInspector = defineInspector({
  formatVersion: 1,
  id: 'email-designer.document',
  objectKind: 'email.document',
  sections: [
    {
      id: 'document',
      titleKey: 'emailDesigner.emailSettings',
      properties: Object.keys(documentSchema.properties).map((key) => ({
        id: key,
        path: `/${key}` as `/${string}`,
        labelKey: `emailDesigner.fields.${key}`,
      })),
    },
  ],
});
/** The email's own settings: subject, preview text, background, paper. */
function DocumentInspector({
  document,
  onChange,
}: ComponentProps<DesignerKit['DocumentInspector']>) {
  const { subject, preheader, backgroundColor, paperColor, paperRadius } = document;
  const session = useBoundInspector({
    kind: 'email.document',
    schema: documentSchema,
    values: {
      subject,
      preheader,
      backgroundColor: backgroundColor ?? '#f4f4f5',
      paperColor: paperColor ?? '#ffffff',
      paperRadius: paperRadius ?? 0,
    },
    presentation: documentInspector,
    writablePaths: documentPaths,
    readOnlyReasons: {},
    notices: [],
    onChange: (next) =>
      onChange({
        ...document,
        subject: String(next.subject ?? ''),
        preheader: String(next.preheader ?? ''),
        backgroundColor: next.backgroundColor as string | undefined,
        paperColor: next.paperColor as string | undefined,
        paperRadius: next.paperRadius as number | undefined,
      }),
  });
  return <PropertyInspector object={session} />;
}

/** Everything of the kit but `render`, which needs the server (see `useStandardDesignerKit`). */
export const standardDesignerParts: Omit<DesignerKit, 'render'> = {
  surfaceClass: cardSurface,
  SaveComponent,
  Languages,
  Tooltip: ({ label, children }) => (
    <Tooltip>
      <TooltipTrigger asChild>{children}</TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  ),
  Frame: ({ selection, ...props }) => (
    <DesignerFrame {...props} propertiesKey={selection} layoutId="email-designer.properties" />
  ),
  Select: ({ id, label, value, onChange, options }) => (
    <Field>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger id={id}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {options.map((option) => (
            <SelectItem key={option.value} value={option.value}>
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </Field>
  ),
  SideButton: DesignerInsertButton,
  // The panel's close button hides the panel: the frame slides it shut; the toolbar's button or a
  // selected block shows it again.
  Panel: function Panel({ title, subtitle, icon, onClose, children }) {
    const panel = useDesignerProperties();
    return (
      <DesignerPropertyPanel
        header={
          <DesignerPropertyHead
            icon={<BlockIcon name={icon ?? 'Sms'} />}
            tile
            title={title}
            subtitle={subtitle}
            closeLabel="Close properties"
            onClose={() => {
              panel?.hide();
              onClose();
            }}
          />
        }
      >
        {children}
      </DesignerPropertyPanel>
    );
  },
  // "Email settings" in the toolbar: shows the panel with the email's own settings, and hides it when
  // it shows just that.
  PanelToggle: function PanelToggle({ label, current, onShow }) {
    const panel = useDesignerProperties();
    const pressed = !!panel?.visible && current;
    return (
      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            data-slot="button"
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label={label}
            aria-pressed={pressed}
            title={label}
            onClick={() => {
              if (pressed) return panel?.hide();
              onShow();
              panel?.show();
            }}
          >
            <Tuning aria-hidden="true" />
          </Button>
        </TooltipTrigger>
        <TooltipContent>{label}</TooltipContent>
      </Tooltip>
    );
  },
  Picker,
  Inspector: BlockInspector,
  DocumentInspector,
  Content: ({ block, definition, children }) => definition.canvas?.(block.values, children) ?? null,
  Sortable: Canvas,
  Block: CanvasBlock,
  Area: CanvasArea,
  Disclosure,
  Item: ({ id, children }) => <SortableItem value={id}>{children}</SortableItem>,
  Handle: ({ children }) => <SortableItemHandle asChild>{children}</SortableItemHandle>,
  Segmented: (props) => <Segmented {...props} tooltips />,
  Message: ({ children, error }) => (
    <AlertMessage tone={error ? 'error' : 'neutral'}>{children}</AlertMessage>
  ),
};

/**
 * The standard kit with the preview from the server (`email-designer.preview`): the Preview tab shows the
 * HTML the server would send, so the browser loads no email engine of its own.
 */
export function useStandardDesignerKit(): DesignerKit {
  const emails = useService('email-designer.emails') as EmailsApi | undefined;
  return useMemo(
    () => ({
      ...standardDesignerParts,
      async render(document) {
        if (!emails) throw new Error('The email designer is not ready yet.');
        // A placeholder shows as itself (`{{customer.name}}`): the preview has no values of a real person.
        const values = Object.fromEntries(
          variableReferences(document).map((name) => [name, `{{${name}}}`]),
        );
        return (await emails.preview({ payload: JSON.stringify(document), values })).html;
      },
    }),
    [emails],
  );
}
