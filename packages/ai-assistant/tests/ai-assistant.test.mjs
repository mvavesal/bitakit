import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cp, mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { createServer as createHttpServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { readUIMessageStream } from 'ai';
import { z } from 'zod';
import { getService } from '@bitakit/core';
import {
  createServer,
  defineAction,
  definePlugin,
  defineService,
  OperationError,
  requestContext,
} from '@bitakit/core/server';
import { database } from '@bitakit/data';
import { defineDatabase } from '@bitakit/data/server';
import { aiModels } from '@bitakit/ai';
import models from '../../ai/dist/server/services/models.js';
import serverPlugin from '../dist/server.js';
import { assistantHandler } from '../dist/route.js';
import {
  assistantLimits,
  assistantHistory,
  assistantTools,
  fitted,
  instructionsOf,
  textOf,
  titleOf,
  toolName,
} from '../dist/index.js';

const here = dirname(fileURLToPath(import.meta.url));

test('titles, texts, sizes and instructions are plain rules', () => {
  assert.equal(toolName('notes.add'), 'notes_add');
  assert.equal(titleOf('  What   is on\nthe list? '), 'What is on the list?');
  const long = titleOf('word '.repeat(40));
  assert.ok(long.length <= assistantLimits.title && long.endsWith('…'), long);
  assert.equal(
    textOf({
      parts: [{ type: 'text', text: 'a' }, { type: 'tool-x' }, { type: 'text', text: 'b' }],
    }),
    'a\nb',
  );
  assert.equal(textOf(null), '');
  // The first question stays, the oldest answers leave first.
  const messages = [
    { role: 'user', text: 'first' },
    ...Array.from({ length: 6 }, (_, index) => ({
      role: 'assistant',
      text: 'x'.repeat(100),
      index,
    })),
  ];
  const kept = fitted(messages, 400);
  assert.equal(kept[0].text, 'first');
  assert.ok(new TextEncoder().encode(JSON.stringify(kept)).length <= 400);
  assert.equal(kept.at(-1).index, 5);
  const text = instructionsOf({
    name: 'Helper',
    instructions: 'Be brief.',
    locale: 'de-DE',
    today: '2026-12-11',
    screen: { path: '/notes', title: 'Notes', details: { count: 2 } },
    hasTools: true,
  });
  assert.match(text, /You are Helper/);
  assert.match(text, /locale "de-DE"/);
  assert.match(text, /"path":"\/notes".*"details":\{"count":2\}/);
  assert.match(text, /Be brief\.$/);
  assert.match(instructionsOf({ name: 'A', today: '2026-12-11', hasTools: false }), /no tools/);
});

/** The UI message stream of one answer: its chunks, and the assistant message they build. */
async function answer(response, previous) {
  const text = await response.text();
  const chunks = text
    .split('\n\n')
    .map((block) => block.trim())
    .filter((block) => block.startsWith('data:'))
    .map((block) => block.slice(5).trim())
    .filter((data) => data && data !== '[DONE]')
    .map((data) => JSON.parse(data));
  let message;
  for await (const snapshot of readUIMessageStream({
    ...(previous ? { message: previous } : {}),
    stream: new ReadableStream({
      start(controller) {
        for (const chunk of chunks) controller.enqueue(chunk);
        controller.close();
      },
    }),
  }))
    message = snapshot;
  return { chunks, message };
}

const eventually = async (check) => {
  for (let round = 0; ; round++)
    try {
      return await check();
    } catch (error) {
      if (round > 40) throw error;
      await new Promise((done) => setTimeout(done, 25));
    }
};

test('the assistant answers with the app’s operations; changes wait for the person', async () => {
  const root = await mkdtemp(join(tmpdir(), 'bitakit-assistant-'));
  // A stand-in for an OpenAI-compatible model that streams: `[call:<tool> <json>]` in the latest
  // question makes it call that tool; after a tool result it answers with what the tool said.
  const asked = [];
  const model = createHttpServer((request, response) => {
    let body = '';
    request.on('data', (chunk) => (body += chunk));
    request.on('end', () => {
      const json = JSON.parse(body);
      asked.push(json);
      const last = json.messages.at(-1);
      const content = (message) =>
        typeof message.content === 'string'
          ? message.content
          : (message.content ?? []).map((part) => part.text ?? '').join('');
      let reply;
      if (last.role === 'tool') reply = { text: `Tool said: ${content(last)}` };
      else {
        const question = content([...json.messages].reverse().find((item) => item.role === 'user'));
        const call = /\[call:(\w+) (\{.*?\})\]/.exec(question);
        reply = call ? { tool: { name: call[1], args: call[2] } } : { text: 'Hello' };
      }
      response.setHeader('content-type', 'text/event-stream');
      const base = {
        id: 'chatcmpl-1',
        object: 'chat.completion.chunk',
        created: 1,
        model: json.model,
      };
      const send = (choices, extra = {}) =>
        response.write(`data: ${JSON.stringify({ ...base, choices, ...extra })}\n\n`);
      if (reply.tool) {
        send([
          {
            index: 0,
            delta: {
              role: 'assistant',
              content: null,
              tool_calls: [
                {
                  index: 0,
                  id: `call_${asked.length}`,
                  type: 'function',
                  function: { name: reply.tool.name, arguments: '' },
                },
              ],
            },
            finish_reason: null,
          },
        ]);
        send([
          {
            index: 0,
            delta: { tool_calls: [{ index: 0, function: { arguments: reply.tool.args } }] },
            finish_reason: null,
          },
        ]);
        send([{ index: 0, delta: {}, finish_reason: 'tool_calls' }]);
      } else {
        send([{ index: 0, delta: { role: 'assistant', content: '' }, finish_reason: null }]);
        send([{ index: 0, delta: { content: reply.text }, finish_reason: null }]);
        send([{ index: 0, delta: {}, finish_reason: 'stop' }]);
      }
      send([], { usage: { prompt_tokens: 100, completion_tokens: 20, total_tokens: 120 } });
      response.end('data: [DONE]\n\n');
    });
  });
  await new Promise((done) => model.listen(0, '127.0.0.1', done));
  process.env.OPENAI_API_KEY = 'test-key';
  process.env.OPENAI_API_URL = `http://127.0.0.1:${model.address().port}/v1`;
  let server;
  try {
    await symlink(resolve(here, '../../../node_modules'), join(root, 'node_modules'));
    await writeFile(
      join(root, 'package.json'),
      JSON.stringify({
        name: 'assistant-test',
        type: 'module',
        bitakit: { id: 'assistant-test', plugin: './plugin' },
      }),
    );
    await mkdir(join(root, 'src/server/models'), { recursive: true });
    for (const [from, name] of [
      ['../../ai/src/server/models/ai.zmodel', 'ai.zmodel'],
      ['../src/server/models/ai-assistant.zmodel', 'ai-assistant.zmodel'],
    ])
      await cp(resolve(here, from), join(root, 'src/server/models', name));
    const migrated = spawnSync(join(root, 'node_modules/.bin/bitakit-data'), ['migrate'], {
      cwd: root,
      encoding: 'utf8',
    });
    assert.equal(migrated.status, 0, migrated.stdout + migrated.stderr);
    const { schema } = await import(
      pathToFileURL(join(root, 'src/bitakit.gen.data/schema.ts')).href
    );
    const { sqlite } = await import('@bitakit/data/sqlite');

    // The app's own operations: `ran` proves which ones executed, and as whom.
    const ran = [];
    const items = ['Bread'];
    const demo = definePlugin({
      id: 'demo',
      actions: {
        list: defineAction({
          title: 'List the items',
          description: 'Lists the items on the shopping list.',
          access: 'organization',
          expose: true,
          type: 'query',
          execute: ({ ctx }) => {
            ran.push(`list:${ctx.user.id}`);
            return { items: [...items] };
          },
        }),
        add: defineAction({
          title: 'Add an item',
          description: 'Adds one item to the shopping list.',
          access: 'organization',
          expose: true,
          input: z.object({ name: z.string().min(1) }),
          execute: ({ ctx, input }) => {
            ran.push(`add:${ctx.user.id}`);
            items.push(input.name);
            return { count: items.length };
          },
        }),
        broken: defineAction({
          title: 'Broken',
          access: 'organization',
          expose: true,
          type: 'query',
          execute: () => {
            throw new OperationError('CONFLICT', 'Reload first.');
          },
        }),
        secret: defineAction({ access: 'organization', execute: () => ran.push('secret') }),
      },
    });
    const host = definePlugin({
      id: 'host',
      actions: {
        calls: defineAction({
          access: 'organization',
          execute: ({ services }) =>
            getService(services, database).trusted.aiCall.count({
              where: { feature: 'assistant' },
            }),
        }),
        // An app that answers in a route of its own keeps the chat through the service.
        keep: defineAction({
          access: 'organization',
          input: z.object({ id: z.string(), title: z.string().optional(), text: z.string() }),
          execute: ({ ctx, services, input }) =>
            getService(services, assistantHistory).save(
              ctx,
              input.id,
              [{ id: 'q1', role: 'user', parts: [{ type: 'text', text: input.text }] }],
              input.title ? { title: input.title } : undefined,
            ),
        }),
      },
      services: {
        database: defineDatabase(schema, sqlite({ file: join(root, '.data/app.db') })),
        // Who calls comes from each request (headers here, the session in an app).
        identity: defineService(
          () => ({
            resolve: (request) => {
              const user = request.headers.get('x-user');
              const organization = request.headers.get('x-org');
              return user
                ? {
                    user: { id: user },
                    ...(organization ? { organization: { id: organization } } : {}),
                  }
                : { user: null };
            },
          }),
          { provides: requestContext },
        ),
        // Another plugin offering its operation, and a gate that refuses one organization.
        neighbour: defineService(({ services, onStart }) => {
          onStart(() => {
            getService(services, assistantTools).offer(['demo.broken']);
            getService(services, aiModels).addGate({
              id: 'closed',
              check: (question) => {
                if (question.ownerId === 'closed')
                  throw new OperationError('FORBIDDEN', 'This organization is closed.', {
                    reason: 'TEST_CLOSED',
                  });
              },
            });
          });
          return {};
        }),
      },
    });
    server = createServer({
      plugins: [host, definePlugin({ id: 'ai', services: { models } }), serverPlugin(), demo],
      configOverrides: {
        ai: { models: [{ id: 'small-model', label: 'Small' }], perMinute: 0 },
        'ai-assistant': {
          name: 'Helper',
          starters: ['What is on the list?', ''],
          instructions: 'Be brief.',
          tools: { 'demo.list': true, 'demo.add': true, 'demo.secret': true, 'demo.missing': true },
        },
      },
    });
    await server.ready;
    const route = assistantHandler(server);
    const headers = (user, organization = 'org1') => ({
      'content-type': 'application/json',
      ...(user ? { 'x-user': user } : {}),
      ...(organization ? { 'x-org': organization } : {}),
    });
    const as = (user, organization) =>
      new Request('http://app.test/api/rpc', { headers: headers(user, organization) });
    const post = (user, body, extra = {}) =>
      route.POST(
        new Request('http://app.test/api/ai-assistant', {
          method: 'POST',
          headers: { ...headers(user, extra.organization ?? 'org1'), ...(extra.headers ?? {}) },
          body: JSON.stringify(body),
        }),
      );
    const user = (id, text) => ({ id, role: 'user', parts: [{ type: 'text', text }] });

    assert.deepEqual(await server.call('ai-assistant.about', undefined, as('ada')), {
      available: true,
      name: 'Helper',
      starters: ['What is on the list?'],
      endpoint: '/api/ai-assistant',
    });

    // A question with a reading tool: it runs as the person, the model reads its result.
    const first = user('m1', '[call:demo_list {}] What is on the list?');
    const one = await answer(
      await post('ada', {
        id: 'chat-one-1234',
        messages: [first],
        locale: 'en',
        screen: { path: '/list', title: 'Shopping', details: { count: 1 } },
      }),
    );
    const offered = asked[0].tools.map((item) => item.function.name).sort();
    assert.deepEqual(offered, ['demo_add', 'demo_broken', 'demo_list']);
    assert.match(asked[0].messages[0].content, /You are Helper/);
    assert.match(asked[0].messages[0].content, /"path":"\/list".*"details":\{"count":1\}/);
    assert.match(asked[0].messages[0].content, /Be brief\./);
    const listed = one.message.parts.find((part) => part.type === 'tool-demo_list');
    assert.equal(listed.state, 'output-available');
    assert.deepEqual(listed.output, { ok: true, result: { items: ['Bread'] } });
    assert.deepEqual(listed.toolMetadata, {
      title: 'List the items',
      operation: 'demo.list',
      asks: false,
    });
    assert.match(textOf(one.message), /Tool said: .*Bread/);
    assert.deepEqual(ran, ['list:ada']);
    const saved = await eventually(async () => {
      const chats = await server.call('ai-assistant.chats', undefined, as('ada'));
      assert.equal(chats.length, 1);
      return chats[0];
    });
    assert.equal(saved.id, 'chat-one-1234');
    assert.equal(saved.title, '[call:demo_list {}] What is on the list?');
    const stored = await server.call('ai-assistant.chat', { id: 'chat-one-1234' }, as('ada'));
    assert.equal(stored.messages.length, 2);
    // Each model step was recorded by `@bitakit/ai` (two steps: the call and the answer).
    assert.equal(await server.call('host.calls', undefined, as('ada'), { exposedOnly: false }), 2);

    // A changing tool waits: nothing runs until the person allows it.
    const ask = user('m2', '[call:demo_add {"name":"Milk"}] Add milk');
    const two = await answer(await post('ada', { id: 'chat-two-1234', messages: [ask] }));
    const waiting = two.message.parts.find((part) => part.type === 'tool-demo_add');
    assert.equal(waiting.state, 'approval-requested');
    assert.deepEqual(waiting.input, { name: 'Milk' });
    assert.equal(waiting.toolMetadata.asks, true);
    assert.deepEqual(items, ['Bread']);
    // Allow: the same request again with the answer; the operation runs as the person.
    waiting.state = 'approval-responded';
    waiting.approval = { id: waiting.approval.id, approved: true };
    const allowed = await answer(
      await post('ada', { id: 'chat-two-1234', messages: [ask, two.message] }),
      two.message,
    );
    assert.deepEqual(items, ['Bread', 'Milk']);
    assert.equal(ran.at(-1), 'add:ada');
    const done = allowed.message.parts.find((part) => part.type === 'tool-demo_add');
    assert.equal(done.state, 'output-available');
    assert.deepEqual(done.output, { ok: true, result: { count: 2 } });
    assert.match(textOf(allowed.message), /Tool said: .*count/);

    // Decline: nothing runs, the model hears no.
    const eggs = user('m3', '[call:demo_add {"name":"Eggs"}] Add eggs');
    const three = await answer(await post('ada', { id: 'chat-three-12', messages: [eggs] }));
    const asking = three.message.parts.find((part) => part.type === 'tool-demo_add');
    asking.state = 'approval-responded';
    asking.approval = { id: asking.approval.id, approved: false };
    const declined = await answer(
      await post('ada', { id: 'chat-three-12', messages: [eggs, three.message] }),
      three.message,
    );
    assert.deepEqual(items, ['Bread', 'Milk']);
    assert.equal(
      declined.message.parts.find((part) => part.type === 'tool-demo_add').state,
      'output-denied',
    );

    // A refusal of the operation reaches the model as words it can explain.
    const broke = await answer(
      await post('ada', {
        id: 'chat-four-123',
        messages: [user('m4', '[call:demo_broken {}] Go')],
      }),
    );
    assert.deepEqual(broke.message.parts.find((part) => part.type === 'tool-demo_broken').output, {
      ok: false,
      error: 'CONFLICT: Reload first.',
    });

    // Refusals before the answer starts come back as JSON with their reason.
    const closed = await post(
      'ada',
      { id: 'chat-five-123', messages: [user('m5', 'Hi')] },
      { organization: 'closed' },
    );
    assert.equal(closed.status, 403);
    assert.equal((await closed.json()).error.reason, 'TEST_CLOSED');
    const nobody = await post(null, { id: 'chat-five-123', messages: [user('m5', 'Hi')] });
    assert.equal(nobody.status, 401);
    const bad = await post('ada', { id: 'x', messages: [] });
    assert.equal(bad.status, 400);
    const foreign = await post(
      'ada',
      { id: 'chat-five-123', messages: [user('m5', 'Hi')] },
      { headers: { origin: 'https://elsewhere.example' } },
    );
    assert.equal(foreign.status, 403);

    // Chats are the person's own, inside the organization they had open.
    assert.deepEqual(await server.call('ai-assistant.chats', undefined, as('bob')), []);
    await assert.rejects(
      server.call('ai-assistant.chat', { id: 'chat-one-1234' }, as('bob')),
      (error) => error.code === 'NOT_FOUND',
    );
    assert.deepEqual(await server.call('ai-assistant.chats', undefined, as('ada', 'org2')), []);
    const before = (await server.call('ai-assistant.chats', undefined, as('ada'))).find(
      (chat) => chat.id === 'chat-one-1234',
    );
    const renamed = await server.call(
      'ai-assistant.rename',
      { id: 'chat-one-1234', title: '  Shopping   list ' },
      as('ada'),
    );
    assert.equal(renamed.title, 'Shopping list');
    // A new name is no activity: the chat keeps its place in the list.
    assert.equal(renamed.updatedAt, before.updatedAt);
    await assert.rejects(
      server.call('ai-assistant.rename', { id: 'chat-one-1234', title: 'Mine now' }, as('bob')),
      (error) => error.code === 'NOT_FOUND',
    );
    assert.deepEqual(await server.call('ai-assistant.remove', { id: 'chat-one-1234' }, as('bob')), {
      removed: false,
    });
    assert.deepEqual(await server.call('ai-assistant.remove', { id: 'chat-one-1234' }, as('ada')), {
      removed: true,
    });
    const left = await server.call('ai-assistant.chats', undefined, as('ada'));
    assert.ok(!left.some((chat) => chat.id === 'chat-one-1234'));
    // A renamed chat keeps its name when the next answer is saved.
    await server.call('ai-assistant.rename', { id: 'chat-two-1234', title: 'Milk' }, as('ada'));
    await answer(
      await post('ada', {
        id: 'chat-two-1234',
        messages: [ask, allowed.message, user('m6', 'Thanks')],
      }),
    );
    const kept = await eventually(async () => {
      const chat = await server.call('ai-assistant.chat', { id: 'chat-two-1234' }, as('ada'));
      assert.equal(chat.messages.length, 4);
      return chat;
    });
    assert.equal(kept.title, 'Milk');
    // An app's own route keeps a chat through the service: the app's title names a new chat, a
    // chat that exists keeps its name, and the chat is the caller's own.
    await server.call(
      'host.keep',
      { id: 'chat-own-1234', title: '  Own   title ', text: 'Hi' },
      as('ada'),
      { exposedOnly: false },
    );
    await server.call(
      'host.keep',
      { id: 'chat-own-1234', title: 'Another', text: 'Hi again' },
      as('ada'),
      { exposedOnly: false },
    );
    const own = await server.call('ai-assistant.chat', { id: 'chat-own-1234' }, as('ada'));
    assert.equal(own.title, 'Own title');
    assert.equal(own.messages[0].parts[0].text, 'Hi again');
    await server.call(
      'host.keep',
      { id: 'chat-own-5678', text: 'What is on the list?' },
      as('ada'),
      { exposedOnly: false },
    );
    assert.equal(
      (await server.call('ai-assistant.chat', { id: 'chat-own-5678' }, as('ada'))).title,
      'What is on the list?',
    );
    await assert.rejects(
      server.call('ai-assistant.chat', { id: 'chat-own-1234' }, as('bob')),
      /NOT_FOUND|does not exist/,
    );
    await assert.rejects(
      server.call('host.keep', { id: 'bad id', text: 'Hi' }, as('ada'), { exposedOnly: false }),
    );
    // The private operation never answers over HTTP.
    assert.ok(!(await server.operations()).find((item) => item.id === 'ai-assistant.open').exposed);
  } finally {
    await server?.stop();
    await new Promise((done) => model.close(done));
    await rm(root, { recursive: true, force: true });
  }
});
