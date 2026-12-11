'use client';
import { useEffect, useState } from 'react';
import { useService, useServiceState } from '@bitakit/ui';
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
  AlertMessage,
  Button,
  ChoiceList,
  CopyField,
  DetailsItem,
  DetailsList,
  DetailsSection,
  HelpHint,
  Input,
  PageHeader,
  Popover,
  PopoverContent,
  PopoverDescription,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
  Segmented,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  SidePanel,
  Spinner,
  StatusChip,
  StatusDot,
  Switch,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Textarea,
} from '@bitakit/ui/components';

// The shared screen parts of `@bitakit/ui`, shown in a plain BitaKit app: this page proves they
// work with nothing but BitaKit's theme (no styles of another app).
type View = 'list' | 'board' | 'calendar';
type Plan = 'free' | 'team';
const views: { value: View; label: string }[] = [
  { value: 'list', label: 'List' },
  { value: 'board', label: 'Board' },
  { value: 'calendar', label: 'Calendar' },
];
const plans: { value: Plan; label: string; description: string }[] = [
  { value: 'free', label: 'Free', description: 'One project, community help.' },
  { value: 'team', label: 'Team', description: 'Unlimited projects and roles.' },
];

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-sm font-medium text-muted-foreground">{title}</h2>
      <div className="flex flex-wrap items-center gap-3">{children}</div>
    </section>
  );
}

/** The app's own plugin `reminders`: a table and a job that survives a restart. */
function Reminders() {
  const reminders = useService('reminders.list');
  const items = useServiceState('reminders.list', (state) => state.items, []);
  const error = useServiceState('reminders.list', (state) => state.error, '');
  const [text, setText] = useState('');
  useEffect(() => {
    void reminders?.load();
  }, [reminders]);
  return (
    <Section title="Work that survives a restart">
      <form
        className="flex w-full max-w-md items-center gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          if (!text.trim()) return;
          void reminders?.add(text).then((added) => added && setText(''));
        }}
      >
        <Input
          aria-label="Reminder"
          placeholder="A reminder (write “retry” to see a second try)"
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
        <Button type="submit">Add</Button>
      </form>
      {error && <AlertMessage tone="error">{error}</AlertMessage>}
      <ul className="flex w-full max-w-md flex-col gap-2">
        {items.map((item) => (
          <li key={item.id} className="flex items-center justify-between gap-3 text-sm">
            <span className="min-w-0 truncate">{item.text}</span>
            <StatusChip tone={item.sent ? 'success' : 'info'} pulse={!item.sent}>
              {item.sent
                ? `Sent · ${item.tries === 1 ? '1 try' : `${item.tries} tries`}`
                : 'Waiting'}
            </StatusChip>
          </li>
        ))}
      </ul>
    </Section>
  );
}

export default function Home() {
  const [view, setView] = useState<View>('list');
  const [plan, setPlan] = useState<Plan>('free');
  const [on, setOn] = useState(true);
  const [panel, setPanel] = useState<'over' | 'docked' | null>(null);
  const [hint, setHint] = useState(true);
  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        title="Data preview"
        subtitle="Settings and reminders are kept in this app's database, in tables their plugins bring themselves."
      />
      <Reminders />
      <Section title="Choices">
        <Segmented<View> label="View" value={view} options={views} onChange={setView} />
        <Select value={view} onValueChange={(value) => setView(value as View)}>
          <SelectTrigger aria-label="View" className="w-40">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {views.map((option) => (
              <SelectItem key={option.value} value={option.value}>
                {option.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <label className="flex items-center gap-2 text-sm">
          <Switch checked={on} onCheckedChange={setOn} /> Notify me
        </label>
        <HelpHint>A hint explains one thing, on hover and on focus.</HelpHint>
      </Section>
      <Section title="One of a few">
        <ChoiceList<Plan>
          label="Plan"
          value={plan}
          options={plans}
          onChange={setPlan}
          variant="cards"
          className="w-full max-w-xl"
        />
      </Section>
      <Section title="Messages">
        <div className="flex w-full max-w-xl flex-col gap-2">
          <AlertMessage tone="info" title="For your information">
            A subtle wash of the tone, the text in the foreground colour.
          </AlertMessage>
          <AlertMessage tone="success">Saved.</AlertMessage>
          <AlertMessage tone="warning" details="The details open on request.">
            This key expires in three days.
          </AlertMessage>
          {hint && (
            <AlertMessage tone="error" onDismiss={() => setHint(false)}>
              The request failed. Try again.
            </AlertMessage>
          )}
        </div>
      </Section>
      <Section title="Status">
        <StatusChip tone="neutral">Draft</StatusChip>
        <StatusChip tone="info">Scheduled</StatusChip>
        <StatusChip tone="success">Published</StatusChip>
        <StatusChip tone="warning">Unpublished changes</StatusChip>
        <StatusChip tone="error">Failed</StatusChip>
        <StatusChip tone="info" pulse>
          Running
        </StatusChip>
        <StatusDot tone="success">Active</StatusDot>
        <StatusDot tone="muted">Off</StatusDot>
        <Spinner />
      </Section>
      <Section title="Tabs and a table">
        <Tabs defaultValue="keys" className="w-full max-w-xl">
          <TabsList>
            <TabsTrigger value="keys">Keys</TabsTrigger>
            <TabsTrigger value="notes">Notes</TabsTrigger>
          </TabsList>
          <TabsContent value="keys">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Name</TableHead>
                  <TableHead>Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                <TableRow>
                  <TableCell>Website</TableCell>
                  <TableCell>
                    <StatusDot tone="success">Active</StatusDot>
                  </TableCell>
                </TableRow>
                <TableRow>
                  <TableCell>Old app</TableCell>
                  <TableCell>
                    <StatusDot tone="destructive">Revoked</StatusDot>
                  </TableCell>
                </TableRow>
              </TableBody>
            </Table>
          </TabsContent>
          <TabsContent value="notes">
            <Textarea aria-label="Notes" placeholder="Write a note" />
          </TabsContent>
        </Tabs>
      </Section>
      <Section title="Copy, more and panels">
        <CopyField
          label="Address"
          value="https://example.test/api/v1"
          className="w-full max-w-xl"
        />
        <Popover>
          <PopoverTrigger asChild>
            <Button variant="outline">Open a popover</Button>
          </PopoverTrigger>
          <PopoverContent>
            <PopoverHeader>
              <PopoverTitle>A popover</PopoverTitle>
              <PopoverDescription>
                It opens and closes with the theme&apos;s motion.
              </PopoverDescription>
            </PopoverHeader>
          </PopoverContent>
        </Popover>
        <Button variant="outline" onClick={() => setPanel('over')}>
          Open the side panel
        </Button>
        <Button variant="outline" onClick={() => setPanel('docked')}>
          Dock the side panel
        </Button>
        <Accordion type="single" collapsible className="w-full max-w-xl">
          <AccordionItem value="more">
            <AccordionTrigger>More</AccordionTrigger>
            <AccordionContent>Shown only when asked for.</AccordionContent>
          </AccordionItem>
        </Accordion>
      </Section>
      <SidePanel
        open={panel !== null}
        onOpenChange={(open) => !open && setPanel(null)}
        docked={panel === 'docked'}
        title="Website key"
        description="A details panel with sections and facts."
        footer={<Button onClick={() => setPanel(null)}>Done</Button>}
      >
        <div className="flex flex-col gap-5">
          <DetailsSection>
            <DetailsList>
              <DetailsItem label="Status">
                <StatusChip tone="success">Active</StatusChip>
              </DetailsItem>
              <DetailsItem label="Created">10 December</DetailsItem>
            </DetailsList>
          </DetailsSection>
          <DetailsSection title="Access" aside="2 areas">
            <p className="text-sm text-muted-foreground">Reads content and media.</p>
          </DetailsSection>
          <DetailsSection title="Advanced" collapsible>
            <CopyField label="Key ID" value="key_2f8c1a" />
          </DetailsSection>
        </div>
      </SidePanel>
    </div>
  );
}
