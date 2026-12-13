'use client';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import Add from 'reicon-react/icons/Add';
import Sms from 'reicon-react/icons/Sms';
import { useBitaKitNavigation, useService } from '@bitakit/ui';
import {
  AlertMessage,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
  Field,
  FieldLabel,
  Input,
  PageHeader,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Skeleton,
  StatusChip,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@bitakit/ui/components';
import { applyEmailBrand } from '../../brands.js';
import type { EmailCatalog } from '../../catalog.js';
import type { EmailsApi } from '../../services/emails.js';
import type { EmailRecord } from '../../store.js';

/** Where one email opens in the designer. */
export const emailPath = (id: string, locale?: string) =>
  `/email-designer/${encodeURIComponent(id)}${locale ? `?locale=${encodeURIComponent(locale)}` : ''}`;
export const emailName = (record: EmailRecord) =>
  String(record.data.name ?? '') || 'Untitled email';
/** Published, a draft, or published with later changes that are not sent yet. */
export function EmailStatus({ record }: { record: EmailRecord }) {
  if (record.publishedRevision === null) return <StatusChip tone="neutral">Draft</StatusChip>;
  return record.revision > record.publishedRevision ? (
    <StatusChip tone="info">Published · changes not published</StatusChip>
  ) : (
    <StatusChip tone="success">Published</StatusChip>
  );
}
const message = (error: unknown) =>
  error instanceof Error && error.message ? error.message : 'Something went wrong.';
/** A starting email's name from its id (`email-blocks.welcome` → Welcome). */
const starterName = (id: string) => {
  const name = id.split('.').pop() ?? id;
  return name.charAt(0).toUpperCase() + name.slice(1).replace(/-/g, ' ');
};

type List =
  | { status: 'loading' }
  | { status: 'error'; error: string }
  | { status: 'ready'; items: EmailRecord[]; total: number };

/** The plugin's own list of emails; the replaceable part `email-designer.list` renders it by default. */
export function EmailList() {
  const emails = useService('email-designer.emails') as EmailsApi | undefined;
  const { Link, navigate } = useBitaKitNavigation();
  const [list, setList] = useState<List>({ status: 'loading' });
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [creating, setCreating] = useState(false);
  // The list follows the search a moment after typing stops.
  useEffect(() => {
    const timer = window.setTimeout(() => setQuery(search.trim()), 250);
    return () => window.clearTimeout(timer);
  }, [search]);
  useEffect(() => {
    if (!emails) return;
    let current = true;
    setList({ status: 'loading' });
    emails
      .list({ kind: 'email-templates', q: query || undefined, pageSize: 100, sort: 'title' })
      .then((found) => current && setList({ status: 'ready', ...found }))
      .catch((error: unknown) => current && setList({ status: 'error', error: message(error) }));
    return () => {
      current = false;
    };
  }, [emails, query, attempt]);
  const open = useCallback(
    (href: string) => (navigate ? navigate(href) : window.location.assign(href)),
    [navigate],
  );
  const Anchor = Link ?? 'a';
  const create = (
    <Button onClick={() => setCreating(true)}>
      <Add aria-hidden="true" />
      New email
    </Button>
  );
  const empty = list.status === 'ready' && list.items.length === 0;
  return (
    <div className="flex min-w-0 flex-col gap-6">
      <PageHeader
        icon={<Sms aria-hidden="true" />}
        title="Emails"
        subtitle="Design the emails your app sends and publish them when they are ready."
        trailing={create}
      />
      {(!empty || query) && (
        <Input
          type="search"
          value={search}
          placeholder="Search emails"
          aria-label="Search emails"
          className="max-w-sm"
          onChange={(event) => setSearch(event.target.value)}
        />
      )}
      {list.status === 'error' && (
        <AlertMessage
          tone="error"
          title="The emails could not be loaded"
          action={
            <Button variant="outline" size="sm" onClick={() => setAttempt((count) => count + 1)}>
              Try again
            </Button>
          }
        >
          {list.error}
        </AlertMessage>
      )}
      {list.status === 'loading' && (
        <div aria-busy="true" aria-label="Loading emails" className="flex flex-col gap-2">
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
        </div>
      )}
      {empty && (
        <Empty>
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <Sms aria-hidden="true" />
            </EmptyMedia>
            <EmptyTitle>{query ? 'No email matches' : 'No emails yet'}</EmptyTitle>
            <EmptyDescription>
              {query
                ? 'Try another word, or clear the search.'
                : 'Start from a ready-made email and change it to your needs.'}
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      )}
      {list.status === 'ready' && !empty && (
        <div className="min-w-0">
          <Table framed>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Language</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {list.items.map((record) => (
                <TableRow key={`${record.documentId}:${record.locale}`}>
                  <TableCell className="font-medium">
                    <Anchor
                      href={emailPath(record.documentId, record.locale)}
                      className="underline-offset-4 hover:underline"
                    >
                      {emailName(record)}
                    </Anchor>
                  </TableCell>
                  <TableCell>
                    <EmailStatus record={record} />
                  </TableCell>
                  <TableCell className="text-muted-foreground">{record.locale}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
      {creating && emails && (
        <NewEmail
          emails={emails}
          onCancel={() => setCreating(false)}
          onCreated={(record) => open(emailPath(record.documentId, record.locale))}
        />
      )}
    </div>
  );
}

/** A name and a starting email; the new email opens in the designer. */
function NewEmail({
  emails,
  onCancel,
  onCreated,
}: {
  emails: EmailsApi;
  onCancel(): void;
  onCreated(record: EmailRecord): void;
}) {
  const catalog = useService('email-designer.catalog') as EmailCatalog | undefined;
  const starters = catalog?.templates ?? [];
  const styles = catalog?.styles ?? [];
  const [styleId, setStyleId] = useState('default');
  const style = styles.find((item) => item.id === styleId);
  const [name, setName] = useState('');
  const [starter, setStarter] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const chosen = starters.find((item) => item.id === starter) ?? starters[0];
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!name.trim() || !chosen || busy) return;
    setBusy(true);
    setError('');
    try {
      onCreated(
        await emails.create({
          kind: 'email-templates',
          data: {
            name: name.trim(),
            category: 'transactional',
            description: '',
            icon: 'Sms',
            payload: JSON.stringify(
              style ? applyEmailBrand(chosen.document, style) : chosen.document,
            ),
          },
        }),
      );
    } catch (failure) {
      setError(message(failure));
      setBusy(false);
    }
  };
  return (
    <Dialog open onOpenChange={(open) => !open && onCancel()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>New email</DialogTitle>
          <DialogDescription>
            It starts as a draft. Nothing is sent before you publish it.
          </DialogDescription>
        </DialogHeader>
        <form className="flex min-w-0 flex-col gap-4" onSubmit={submit}>
          <Field>
            <FieldLabel htmlFor="email-designer-new-name">Name</FieldLabel>
            <Input
              id="email-designer-new-name"
              autoFocus
              required
              maxLength={100}
              value={name}
              placeholder="Welcome email"
              onChange={(event) => setName(event.target.value)}
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="email-designer-new-starter">Start from</FieldLabel>
            <Select value={chosen?.id ?? ''} onValueChange={setStarter}>
              <SelectTrigger id="email-designer-new-starter" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {starters.map((item) => (
                  <SelectItem key={item.id} value={item.id}>
                    {item.source === 'plugin' ? item.title : starterName(item.id)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          {styles.length > 0 && (
            <Field>
              <FieldLabel htmlFor="email-designer-new-style">Email style</FieldLabel>
              <Select value={styleId} onValueChange={setStyleId}>
                <SelectTrigger id="email-designer-new-style" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="default">Keep template style</SelectItem>
                  {styles.map((item) => (
                    <SelectItem key={item.id} value={item.id}>
                      {item.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          )}
          {error && <AlertMessage tone="error">{error}</AlertMessage>}
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onCancel}>
              Cancel
            </Button>
            <Button type="submit" disabled={!name.trim() || !chosen || busy}>
              <Add aria-hidden="true" />
              Create email
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
