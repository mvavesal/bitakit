# @bitakit/scheduler

![BitaKit Scheduler. Run tasks on a schedule.](https://raw.githubusercontent.com/mvavesal/bitakit/main/docs/assets/package-previews/scheduler.webp)

UI-free, in-process scheduling for BitaKit. Tasks are executable feature code; schedules and
sources are data. Croner owns cron/date/timezone scheduling in Node and browsers.

Read [AGENTS.md](https://github.com/mvavesal/bitakit/blob/main/packages/scheduler/AGENTS.md) for the complete package contract, source lifecycle,
discovery, manual server composition and tracing. Runnable examples live in
[`examples/`](https://github.com/mvavesal/bitakit/tree/main/packages/scheduler/examples).

Source responsibilities: `define.ts` declares tasks/schedules; `discovered.ts` adapts the shared
contribution expansion; `engine.ts` owns execution and reconciliation; `sources.ts` reads data
and URLs; `server/index.ts` reads/watches Node files; `plugin.ts` binds Core lifecycle/events.

On serverless hosts a cron route calls `runDue({ within })`: it runs each schedule's latest slot
in the window and hands the task its `schedule` and `slot`, so the task can claim each slot once.

This is not a durable queue: no persistence, exactly-once, leader election or closed-tab guarantee.
Install the plugin in the runtime that owns the work; server and browser runtimes are independent.
