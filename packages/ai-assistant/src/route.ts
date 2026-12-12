import {
  convertToModelMessages,
  createIdGenerator,
  jsonSchema,
  stepCountIs,
  streamText,
  tool,
  validateUIMessages,
  type ToolSet,
  type UIMessage,
} from 'ai';
import {
  crossOrigin,
  isOperationError,
  type FetchHandlerOptions,
  type JsonSchema,
  type OperationInfo,
} from '@bitakit/core/server';
import { z } from 'zod';
import {
  assistantLimits,
  chatKeyPattern,
  toolName,
  type AssistantToolResult,
  type AssistantTurn,
} from './index.js';

/**
 * `assistantHandler(server)`: the route the panel streams answers from (POST, the AI SDK's UI
 * message stream). It asks the private operation `ai-assistant.open` for the turn – as the person of
 * this request, so the organization, the gates and the credits hold – and offers the operations of
 * the turn as tools. Every tool call runs through `server.call(id, input, request)`: the person's
 * own access decides, exactly as if their browser called it. A `query` runs at once; any other
 * operation waits for the person's OK in the chat. Server only.
 */

/** What this route needs of a BitaKit server (`createServer(…)` or the generated `server`). */
export type AssistantServer = {
  as(request: Request): unknown;
  operations(): Promise<readonly OperationInfo[]>;
  call(
    id: string,
    input: unknown,
    request: Request,
    options?: { exposedOnly?: boolean },
  ): Promise<unknown>;
};

export type AssistantHandlerOptions = Pick<FetchHandlerOptions, 'trustedOrigins' | 'origin'>;

const body = z.object({
  id: z.string().regex(chatKeyPattern),
  messages: z.array(z.unknown()).min(1).max(assistantLimits.messages),
  locale: z.string().max(35).optional(),
  screen: z
    .object({
      path: z.string().max(500).optional(),
      title: z.string().max(200).optional(),
      details: z.record(z.string().max(100), z.unknown()).optional(),
    })
    .optional(),
});

const isObjectSchema = (schema: JsonSchema | undefined) => !!schema && schema.type === 'object';
const json = (status: number, value: unknown) =>
  Response.json(value, { status, headers: { 'cache-control': 'no-store' } });
const refusal = (status: number, code: string, message: string, reason?: string) =>
  json(status, { error: { code, message, ...(reason ? { reason } : {}) } });

/** A tool's input as the model sees it: the operation's object schema, or `{ input }` around another. */
function inputSchemaOf(operation: OperationInfo) {
  const { $schema: _ignored, ...schema } = (operation.input ?? {}) as Record<string, unknown>;
  if (!operation.input) return { wrapped: false, schema: { type: 'object', properties: {} } };
  if (isObjectSchema(operation.input)) return { wrapped: false, schema };
  return {
    wrapped: true,
    schema: { type: 'object', properties: { input: schema }, required: ['input'] },
  };
}

/** What the model reads of a result: the value, or its JSON cut to a size it can afford. */
function resultOf(result: unknown): AssistantToolResult {
  if (result === undefined) return { ok: true, result: 'Done.' };
  const text = JSON.stringify(result) ?? 'null';
  return text.length > assistantLimits.toolResult
    ? { ok: true, result: `${text.slice(0, assistantLimits.toolResult)}…`, cut: true }
    : { ok: true, result };
}

/** A refusal is something the model can explain; any other failure stays generic. */
function failureOf(error: unknown): AssistantToolResult {
  if (!isOperationError(error)) return { ok: false, error: 'The operation failed.' };
  return {
    ok: false,
    error: [
      `${error.code}: ${String(error.safeMessage)}`,
      ...(error.issues ?? []).map(
        (issue) => `- ${issue.path.join('.') || 'input'}: ${String(issue.message)}`,
      ),
    ].join('\n'),
  };
}

/** The answer's error as the panel shows it: a refusal's own sentence, never internals. */
function streamError(error: unknown): string {
  if (isOperationError(error)) return String(error.safeMessage);
  return 'The AI model did not answer. Try again in a moment.';
}

export function assistantHandler(server: AssistantServer, options: AssistantHandlerOptions = {}) {
  const policy = crossOrigin(options, 'assistantHandler');
  let known: Promise<Map<string, OperationInfo>> | undefined;
  const warned = new Set<string>();

  const toolsOf = async (turn: AssistantTurn, request: Request) => {
    known ??= server.operations().then((list) => new Map(list.map((item) => [item.id, item])));
    const operations = await known;
    const tools: ToolSet = {};
    for (const id of turn.tools) {
      const operation = operations.get(id);
      if (!operation?.exposed) {
        if (!warned.has(id)) {
          warned.add(id);
          console.warn(
            `[ai-assistant] "${id}" is not an exposed operation of this server; the assistant leaves it out.`,
          );
        }
        continue;
      }
      const name = toolName(id);
      const { wrapped, schema } = inputSchemaOf(operation);
      const asks = operation.type !== 'query';
      tools[name] = tool({
        description: operation.description ?? operation.title ?? id,
        // For the chat, never sent to the model: the card's title and whether it asked first.
        metadata: { title: operation.title ?? id, operation: id, asks },
        inputSchema: jsonSchema(schema as Parameters<typeof jsonSchema>[0]),
        needsApproval: asks,
        execute: async (args: unknown) => {
          const value = wrapped
            ? (args as { input?: unknown } | undefined)?.input
            : operation.input
              ? (args ?? {})
              : undefined;
          try {
            return resultOf(await server.call(id, value, request, { exposedOnly: true }));
          } catch (error) {
            return failureOf(error);
          }
        },
      });
    }
    return tools;
  };

  const POST = async (request: Request): Promise<Response> => {
    if (!policy.allowed(request))
      return refusal(403, 'FORBIDDEN', 'Cross-origin requests are not allowed.');
    if (Number(request.headers.get('content-length') ?? 0) > assistantLimits.body)
      return refusal(413, 'BAD_REQUEST', 'The chat is too long. Start a new chat.');
    let raw: unknown;
    try {
      const text = await request.text();
      if (text.length > assistantLimits.body)
        return refusal(413, 'BAD_REQUEST', 'The chat is too long. Start a new chat.');
      raw = JSON.parse(text);
    } catch {
      return refusal(400, 'BAD_REQUEST', 'The request is not JSON.');
    }
    const parsed = body.safeParse(raw);
    if (!parsed.success) return refusal(400, 'BAD_REQUEST', 'The request is not a chat.');
    const input = parsed.data;

    const caller = server.as(request) as {
      'ai-assistant'?: { open?: (input: unknown) => Promise<AssistantTurn> };
    };
    const open = caller['ai-assistant']?.open;
    if (typeof open !== 'function')
      return refusal(404, 'NOT_FOUND', 'The assistant is not installed.');
    let turn: AssistantTurn;
    try {
      turn = await open({
        chat: input.id,
        ...(input.locale ? { locale: input.locale } : {}),
        ...(input.screen ? { screen: input.screen } : {}),
      });
    } catch (error) {
      if (!isOperationError(error)) throw error;
      return json(error.status, { error: error.toJSON() });
    }

    const tools = await toolsOf(turn, request);
    // The shape only: an older chat may hold calls of a tool the app no longer offers.
    let messages: UIMessage[];
    try {
      messages = await validateUIMessages<UIMessage>({ messages: input.messages });
    } catch {
      return refusal(400, 'BAD_REQUEST', 'The chat could not be read. Start a new chat.');
    }

    const result = streamText({
      model: turn.call.model,
      system: turn.instructions,
      messages: await convertToModelMessages(messages, { tools, ignoreIncompleteToolCalls: true }),
      tools,
      stopWhen: stepCountIs(turn.steps),
      abortSignal: request.signal,
      // The first step passed its gates in `ai-assistant.open`; every further step asks again.
      prepareStep: async ({ stepNumber }) => {
        if (stepNumber > 0) await turn.call.admit();
        return undefined;
      },
      onStepFinish: async ({ usage }) => {
        await turn.call.used(usage);
      },
    });
    return result.toUIMessageStreamResponse({
      originalMessages: messages,
      generateMessageId: createIdGenerator({ prefix: 'msg', size: 16 }),
      onFinish: async ({ messages: finished }) => {
        try {
          await turn.save(finished);
        } catch (error) {
          console.error(`[ai-assistant] The chat could not be saved: ${(error as Error).message}`);
        }
      },
      onError: streamError,
      headers: { 'cache-control': 'no-store' },
    });
  };
  return { POST };
}
