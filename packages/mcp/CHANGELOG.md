# @bitakit/mcp

## 0.3.5

### Patch Changes

- dc05e0f: A refusal reaches the agent as `CODE: message` also when the app's bundler loaded Core twice
  (for example in a Next.js route), and lists the invalid input fields; before, such a refusal
  read "The operation failed."

## 0.3.4

### Patch Changes

- c6b0819: `mcpHandler` takes `instructions`, which a client hands its agent on connecting.

## 0.3.3

### Patch Changes

- cf8c8a4: `@bitakit/orpc` and `@bitakit/mcp` build `dist` before packing; their 0.3.1 tarballs shipped without it and could not be imported. `bitakit doctor` reports the installed version of packages that do not export `./package.json`, such as `@bitakit/core` and `@bitakit/next`, instead of "missing". New Next.js apps start from create-next-app 16.4.6 (Next.js 16.4.6), which fixes the moderate advisories in Next.js 16.0.0–16.4.4.

## 0.3.2

### Patch Changes

- 4de4207: Add the BitaKit package preview card to each package README.
- Updated dependencies [4de4207]
  - @bitakit/core@0.3.5

## 0.3.1

### Patch Changes

- 3dd663f: New optional package `@bitakit/mcp`: `mcpHandler(server, { tools })` offers the named, exposed operations as MCP tools (Streamable HTTP, stateless). Each call goes through `server.call(…, { exposedOnly: true })` with its own request, so the app's `requestContext` and the operations' access rules decide; refusals reach the agent as `CODE: message`.
- faa7969: Server guards: CORS for `trustedOrigins` (preflight and response headers, never `*`; `crossOrigin` for other transports), rate limits for exposed `public` operations over HTTP (`createServer(config, { rateLimit })`, 120 a minute per client by default, 429 with `Retry-After`, replaceable store), and `server.system(name, { organizationId, permissions })`, the principal for jobs and webhooks that grants exactly the given permissions and never comes from a request. `OperationError` carries `retryAfter`.
- Updated dependencies [e4e9440]
- Updated dependencies [a8f1ce8]
- Updated dependencies [636efcb]
- Updated dependencies [d113780]
- Updated dependencies [ab106bc]
- Updated dependencies [faa7969]
- Updated dependencies [70d0d5c]
  - @bitakit/core@0.3.3
