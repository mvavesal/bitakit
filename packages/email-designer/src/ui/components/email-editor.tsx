'use client';
import { useCallback, useEffect, useId, useMemo, useRef, useState, type FormEvent } from 'react';
import More from 'reicon-react/icons/More';
import { isOperationError } from '@bitakit/core';
import { useBitaKitNavigation, useService } from '@bitakit/ui';
import {
  AlertMessage,
  BackLink,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  Field,
  FieldLabel,
  Input,
  PageHeader,
  Skeleton,
  TooltipProvider,
} from '@bitakit/ui/components';
import { StandardInspectorProvider } from '@bitakit/property-inspector/standard';
import type { EmailCatalog } from '../../catalog.js';
import { variableReferences, type EmailDocument } from '../../index.js';
import type { CanvasSession } from '@bitakit/canvas';
import { emailCanvasView } from '../../canvas.js';
import { EmailDesigner, type EmailDesignerSession } from '../../react.js';
import type { EmailsApi } from '../../services/emails.js';
import type { EmailRecord } from '../../store.js';
import { emailDesignerSay } from '../../texts.js';
import { EmailStatus, emailName } from './email-list.js';
import { useStandardDesignerKit } from './kit.js';

const kind = 'email-templates' as const;
const listPath = '/email-designer';
const message = (error: unknown) =>
  isOperationError(error)
    ? error.reason === 'EMAIL_CONFLICT'
      ? 'Someone else changed this email meanwhile. Reload the page to see their version.'
      : error.safeMessage
    : error instanceof Error && error.message
      ? error.message
      : 'Something went wrong.';
const parse = (record: EmailRecord): EmailDocument | null => {
  try {
    return JSON.parse(String(record.data.payload ?? '')) as EmailDocument;
  } catch {
    return null;
  }
};

type Loaded =
  | { status: 'loading' }
  | { status: 'error'; error: string }
  | { status: 'ready'; record: EmailRecord };

/**
 * The plugin's own designer screen for one email; the replaceable part `email-designer.editor` renders
 * it by default. Save keeps the draft, Publish makes this version the one that is sent.
 */
export function EmailEditor({ documentId, locale }: { documentId: string; locale?: string }) {
  const emails = useService('email-designer.emails') as EmailsApi | undefined;
  const catalog = useService('email-designer.catalog') as EmailCatalog | undefined;
  const { Link, navigate } = useBitaKitNavigation();
  const kit = useStandardDesignerKit();
  const [loaded, setLoaded] = useState<Loaded>({ status: 'loading' });
  // What the canvas shows now, as the text that is stored; `saved` is what the server has.
  const [payload, setPayload] = useState('');
  const [saved, setSaved] = useState('');
  const [busy, setBusy] = useState('');
  const [notice, setNotice] = useState<{ error: boolean; text: string } | null>(null);
  const [dialog, setDialog] = useState<'' | 'send' | 'archive'>('');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!emails) return;
    let current = true;
    setLoaded({ status: 'loading' });
    emails
      .get({ kind, id: documentId, locale })
      .then((record) => {
        if (!current) return;
        const text = String(record.data.payload ?? '');
        setSaved(text);
        setPayload(text);
        setLoaded({ status: 'ready', record });
      })
      .catch((error: unknown) => current && setLoaded({ status: 'error', error: message(error) }));
    return () => {
      current = false;
    };
  }, [emails, documentId, locale, attempt]);
  const record = loaded.status === 'ready' ? loaded.record : null;
  const canvas = useService('canvas.session') as CanvasSession | undefined;
  const viewId = useId();
  const detach = useRef<(() => void) | undefined>(undefined);
  const connect = useCallback(
    (session: EmailDesignerSession | null) => {
      detach.current?.();
      detach.current =
        session && canvas && record
          ? canvas.attach(
              emailCanvasView(session, {
                viewId,
                documentId: record.documentId,
                version: record.version,
                locale: record.locale,
              }),
            )
          : undefined;
    },
    [canvas, viewId, record],
  );
  const initial = useMemo(
    () => (record ? parse(record) : null),
    [record?.documentId, record?.locale],
  ); // eslint-disable-line react-hooks/exhaustive-deps
  // The canvas reports its document after every change, and once when it opens: that first report is the stored email.
  const first = useRef(true);
  const onDocumentsChange = useCallback((documents: Record<string, EmailDocument>) => {
    const document = Object.values(documents)[0];
    if (!document) return;
    const text = JSON.stringify(document);
    if (first.current) {
      first.current = false;
      setSaved(text);
    }
    setPayload(text);
  }, []);
  const dirty = payload !== saved;
  // Leaving with changes that are not saved asks first.
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);
  const at = record ? { kind, id: record.documentId, locale: record.locale } : null;
  const run = async (name: string, work: () => Promise<string | void>) => {
    if (busy) return;
    setBusy(name);
    setNotice(null);
    try {
      const done = await work();
      if (done) setNotice({ error: false, text: done });
    } catch (error) {
      setNotice({ error: true, text: message(error) });
    } finally {
      setBusy('');
    }
  };
  const store = async (): Promise<EmailRecord> => {
    if (!emails || !record || !at) throw new Error('The email is not loaded yet.');
    if (!dirty) return record;
    const text = payload;
    const next = await emails.save({
      ...at,
      version: record.version,
      data: { ...record.data, payload: text },
    });
    setSaved(text);
    setLoaded({ status: 'ready', record: next });
    return next;
  };
  const publish = (published: boolean) =>
    run(published ? 'publish' : 'unpublish', async () => {
      const current = await store();
      const next = await emails!.publish({ ...at!, version: current.version, published });
      setLoaded({ status: 'ready', record: next });
      return published
        ? 'Published. This version is the one that is sent now.'
        : 'No longer published.';
    });
  const back = (
    <BackLink href={listPath} as={Link ?? 'a'}>
      All emails
    </BackLink>
  );
  if (loaded.status === 'loading' || !catalog)
    return (
      <div aria-busy="true" aria-label="Loading the email" className="flex flex-col gap-4">
        {back}
        <Skeleton className="h-10 w-72" />
        <Skeleton className="h-[32rem] w-full" />
      </div>
    );
  if (loaded.status === 'error' || !record || !initial)
    return (
      <div className="flex flex-col gap-4">
        {back}
        <AlertMessage
          tone="error"
          title="The email could not be opened"
          action={
            <Button variant="outline" size="sm" onClick={() => setAttempt((count) => count + 1)}>
              Try again
            </Button>
          }
        >
          {loaded.status === 'error' ? loaded.error : 'Its content cannot be read.'}
        </AlertMessage>
      </div>
    );
  const isPublished = record.publishedRevision !== null;
  const upToDate = isPublished && record.revision === record.publishedRevision && !dirty;
  return (
    <div className="flex min-w-0 flex-col gap-4 pb-8">
      <PageHeader
        before={back}
        title={emailName(record)}
        subtitle={
          <span className="flex flex-wrap items-center gap-2">
            <EmailStatus record={record} />
            <span>{record.locale}</span>
            {dirty && <span>· Changes not saved</span>}
          </span>
        }
        trailing={
          <div className="flex flex-wrap items-center gap-2">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon" aria-label="More actions" title="More actions">
                  <More aria-hidden="true" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem disabled={!isPublished} onSelect={() => setDialog('send')}>
                  Send a test email
                </DropdownMenuItem>
                <DropdownMenuItem disabled={!isPublished} onSelect={() => void publish(false)}>
                  Unpublish
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem variant="destructive" onSelect={() => setDialog('archive')}>
                  Archive
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            <Button
              variant="outline"
              disabled={!!busy || upToDate}
              onClick={() => void publish(true)}
            >
              {busy === 'publish' ? 'Publishing…' : 'Publish'}
            </Button>
            <Button
              disabled={!!busy || !dirty}
              onClick={() =>
                void run('save', async () => {
                  await store();
                  return 'Saved.';
                })
              }
            >
              {busy === 'save' ? 'Saving…' : 'Save'}
            </Button>
          </div>
        }
      />
      {notice && (
        <div role={notice.error ? 'alert' : 'status'}>
          <AlertMessage tone={notice.error ? 'error' : 'success'}>{notice.text}</AlertMessage>
        </div>
      )}
      <TooltipProvider>
        <StandardInspectorProvider translate={emailDesignerSay}>
          <EmailDesigner
            key={`${record.documentId}:${record.locale}`}
            initial={initial}
            definitions={catalog.blocks}
            kit={kit}
            say={emailDesignerSay}
            onDocumentsChange={onDocumentsChange}
            onSession={canvas ? connect : undefined}
            // The standard screens have no component library yet.
            keepComponents={false}
          />
        </StandardInspectorProvider>
      </TooltipProvider>
      {dialog === 'send' && emails && (
        <SendTest
          emails={emails}
          record={record}
          pending={dirty || record.revision !== record.publishedRevision}
          onClose={() => setDialog('')}
        />
      )}
      {dialog === 'archive' && (
        <Dialog open onOpenChange={(open) => !open && setDialog('')}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Archive this email?</DialogTitle>
              <DialogDescription>
                It leaves the list and can no longer be sent. Its versions are kept.
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button variant="ghost" onClick={() => setDialog('')}>
                Cancel
              </Button>
              <Button
                variant="destructive"
                disabled={!!busy}
                onClick={() =>
                  void run('archive', async () => {
                    await emails!.archive({ ...at!, version: record.version });
                    setSaved(payload);
                    if (navigate) navigate(listPath);
                    else window.location.assign(listPath);
                  }).then(() => setDialog(''))
                }
              >
                Archive
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}

/** One address and a value for every placeholder of the email; sends the published version. */
function SendTest({
  emails,
  record,
  pending,
  onClose,
}: {
  emails: EmailsApi;
  record: EmailRecord;
  pending: boolean;
  onClose(): void;
}) {
  const names = useMemo(() => {
    const document = parse(record);
    return document ? variableReferences(document) : [];
  }, [record]);
  const [to, setTo] = useState('');
  const [values, setValues] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ error: boolean; text: string } | null>(null);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setResult(null);
    try {
      const sent = await emails.send({
        template: record.documentId,
        locale: record.locale,
        to: [to.trim()],
        values: Object.fromEntries(names.map((name) => [name, values[name] ?? ''])),
      });
      setResult({ error: false, text: `Sent to ${to.trim()}: "${sent.subject}".` });
    } catch (error) {
      setResult({ error: true, text: message(error) });
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Send a test email</DialogTitle>
          <DialogDescription>
            {pending
              ? 'The published version is sent. Your later changes are not in it yet.'
              : 'The published version is sent.'}
          </DialogDescription>
        </DialogHeader>
        <form className="flex min-w-0 flex-col gap-4" onSubmit={submit}>
          <Field>
            <FieldLabel htmlFor="email-designer-test-to">To</FieldLabel>
            <Input
              id="email-designer-test-to"
              type="email"
              autoFocus
              required
              maxLength={254}
              value={to}
              placeholder="you@example.com"
              onChange={(event) => setTo(event.target.value)}
            />
          </Field>
          {names.map((name) => (
            <Field key={name}>
              <FieldLabel htmlFor={`email-designer-test-${name}`}>{name}</FieldLabel>
              <Input
                id={`email-designer-test-${name}`}
                required
                maxLength={500}
                value={values[name] ?? ''}
                onChange={(event) => setValues((all) => ({ ...all, [name]: event.target.value }))}
              />
            </Field>
          ))}
          {result && (
            <div role={result.error ? 'alert' : 'status'}>
              <AlertMessage tone={result.error ? 'error' : 'success'}>{result.text}</AlertMessage>
            </div>
          )}
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose}>
              Close
            </Button>
            <Button type="submit" disabled={busy || !to.trim()}>
              {busy ? 'Sending…' : 'Send test'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
