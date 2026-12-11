import { defineService } from '@bitakit/core';
import type {
  WorkflowCatalog,
  WorkflowGraph,
  WorkflowRunDetails,
  WorkflowRunView,
  WorkflowSummary,
  WorkflowVersionView,
  WorkflowView,
} from '../index.js';

type Change = { id: string; expectedVersion: number };
/** The plugin's exposed operations as the screens call them (`workflows.manage`). */
export type WorkflowsManage = {
  catalog(): Promise<WorkflowCatalog>;
  list(): Promise<WorkflowSummary[]>;
  get(input: { id: string }): Promise<WorkflowView>;
  create(input: {
    name: string;
    description?: string;
    trigger?: string;
    graph?: unknown;
    icon?: string;
    color?: string;
  }): Promise<WorkflowView>;
  /** The draft's name, description or steps; the published version stays as it is. */
  save(
    input: Change & {
      name?: string;
      description?: string;
      icon?: string;
      color?: string;
      graph?: WorkflowGraph;
    },
  ): Promise<WorkflowView>;
  publish(input: Change): Promise<WorkflowView>;
  switch(input: Change & { enabled: boolean }): Promise<WorkflowView>;
  remove(input: Change): Promise<void>;
  start(input: { id: string; data?: Record<string, unknown> }): Promise<WorkflowRunView>;
  runs(input: { workflowId: string; before?: string }): Promise<WorkflowRunView[]>;
  run(input: { id: string }): Promise<WorkflowRunDetails>;
  cancel(input: { id: string }): Promise<WorkflowRunDetails>;
  /** Runs the draft as a test with the data a trigger would give. */
  try(input: {
    id: string;
    data?: Record<string, unknown>;
    trigger?: string;
  }): Promise<WorkflowRunView>;
  /** Runs a finished run again as a test. */
  replay(input: { runId: string }): Promise<WorkflowRunView>;
  versions(input: { id: string }): Promise<WorkflowVersionView[]>;
  uses(input: {
    id: string;
  }): Promise<{ workflowId: string; name: string; block: string; published: boolean }[]>;
};

export default defineService(({ remote }): WorkflowsManage => {
  const api = (): WorkflowsManage => {
    const found = (remote as unknown as Record<string, WorkflowsManage | undefined>).workflows;
    if (!found?.list)
      throw new Error(
        "The workflows' operations are not published: add 'workflows.*' to `server.publish` in bitakit.config.ts.",
      );
    return found;
  };
  return {
    catalog: () => api().catalog(),
    list: () => api().list(),
    get: (input) => api().get(input),
    create: (input) => api().create(input),
    save: (input) => api().save(input),
    publish: (input) => api().publish(input),
    switch: (input) => api().switch(input),
    remove: (input) => api().remove(input),
    start: (input) => api().start(input),
    runs: (input) => api().runs(input),
    run: (input) => api().run(input),
    cancel: (input) => api().cancel(input),
    try: (input) => api().try(input),
    replay: (input) => api().replay(input),
    versions: (input) => api().versions(input),
    uses: (input) => api().uses(input),
  };
});
