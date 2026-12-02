import { ref, computed } from 'vue';
import { axiosPost } from '@/shared/libs/api/request';
import { GUIDED_STEPS } from './steps';

/**
 * How far through a migration this installation has got, worked out from the data
 * itself rather than from anything remembered about the user.
 *
 * ## Why from the data
 *
 * A product tour replays a fixed order and needs to remember where it left off. This
 * does not: someone who registered a source service last week and comes back today is
 * on step 2 because a source service exists and nothing has been collected - the same
 * answer on any browser, on any machine, for anyone looking. Nothing has to be stored
 * for that to hold.
 *
 * ## Why it stops at the first gap
 *
 * The steps only ever run in order, so the first one that is not done is where the
 * user is - what comes after it cannot have happened. Checking stops there. Someone
 * starting out costs one call; only a finished installation is looked at end to end,
 * and a finished installation is not asked again.
 *
 * ## Why a failure produces nothing
 *
 * If a call fails, the answer is unknown - not "nothing exists". Treating a failure as
 * an empty installation would greet someone who has been working here for weeks as a
 * first-time visitor. On failure this reports `failed` and every piece of guidance
 * stays off the screen.
 */

const LIST_SOURCE_GROUP = 'cm-honeybee/list-source-group';
/*
  The *refined* view, not the raw one.

  The raw group-level call used to crash the service outright when nothing had been
  collected yet - a nil dereference, no response at all - which is the most common state
  there is: connections registered a moment ago. The refined call answers the same
  question and, asked in that same state, replies properly with an error instead of dying.

  Fixed upstream on 2026-08-11 (cloud-barista/cm-honeybee#70, commit ae40679), but that
  is later than v0.5.10 and so is in no released image yet - and our lineup is further
  back still. Keep the refined call until a release carrying the fix is in the lineup;
  there is nothing to gain by switching before then, since both answer the same question.
*/
const GET_INFRA_INFO_SOURCE_GROUP =
  'cm-honeybee/get-infra-info-source-group-refined';
const GET_MODELS = 'cm-damselfly/GetModels';
const LIST_WORKFLOW = 'cm-cicada/list-workflow';
const GET_WORKFLOW_RUNS = 'cm-cicada/get-workflow-runs';

export type ProgressState = 'idle' | 'loading' | 'ready' | 'failed';

/** 1-5 while there is something left to do, or `done` once every step is behind you. */
export type CurrentStep = 1 | 2 | 3 | 4 | 5 | 'done';

const state = ref<ProgressState>('idle');
const current = ref<CurrentStep>(1);

/**
 * What the last reading actually found, step by step.
 *
 * The step number alone says "you are on 1" without saying why, and the reader who has
 * just registered a source service and still sees step 1 has no way to tell a stale
 * answer from a missing connection. These are the counts the rules were applied to, so
 * the screen can show the condition and how far it is met in the same breath.
 */
export interface ProgressFacts {
  sourceServices: number;
  connections: number;
  collected: boolean;
  sourceModels: number;
  targetModels: number;
  workflows: number;
  runs: boolean;
}

const EMPTY_FACTS: ProgressFacts = {
  sourceServices: 0,
  connections: 0,
  collected: false,
  sourceModels: 0,
  targetModels: 0,
  workflows: 0,
  runs: false,
};

const facts = ref<ProgressFacts>({ ...EMPTY_FACTS });

/** Guidance only ever speaks when the answer is known. */
export const progressState = computed(() => state.value);
export const currentStep = computed(() => current.value);
/** The counts behind the current answer, for screens that show the completion condition. */
export const progressFacts = computed(() => facts.value);
export const progressKnown = computed(() => state.value === 'ready');
export const isFinished = computed(
  () => state.value === 'ready' && current.value === 'done',
);

/** The step the user is on, when there is one. */
export const currentGuidedStep = computed(() =>
  typeof current.value === 'number'
    ? (GUIDED_STEPS[current.value - 1] ?? null)
    : null,
);

function asArray(payload: any): any[] {
  if (Array.isArray(payload)) return payload;
  if (payload && Array.isArray(payload.responseData))
    return payload.responseData;
  if (payload && Array.isArray(payload.data)) return payload.data;
  return [];
}

/**
 * The answer itself, never the envelope it arrived in.
 *
 * `responseData` is `null` when there is nothing to report - no collection yet, no models
 * yet. Falling back to `res.data` on that null hands back the envelope, which is an object
 * with keys in it, and every "is there anything here" test then reads as yes. That is how
 * a source group with no connections and nothing collected reported step 2 as finished.
 *
 * So the envelope is unwrapped by *presence of the field*, not by whether it is empty.
 */
async function post(operationId: string, body: unknown): Promise<any> {
  const res = await axiosPost<any, unknown>(operationId, body ?? {});
  const data: any = res?.data;
  if (data && typeof data === 'object' && 'responseData' in data) {
    return data.responseData ?? null;
  }
  return data ?? null;
}

/** Step 1 - is there anything registered to migrate from? */
async function sourceGroups(): Promise<any[]> {
  const payload = await post(LIST_SOURCE_GROUP, {});
  // honeybee returns null rather than an empty array when there are none.
  return asArray(payload?.source_group ?? payload);
}

/**
 * How many servers are registered under a source group.
 *
 * A group on its own migrates nothing - it is a folder until a connection is put in it,
 * and Collect has nothing to reach. So step 1 is finished by *group and connection*, not
 * by the group alone. `list-source-group` already carries this count, so asking costs no
 * extra call.
 */
function connectionCount(group: any): number {
  const raw = group?.connection_info_status_count?.connection_info_total;
  const parsed = typeof raw === 'number' ? raw : Number(raw);
  return Number.isFinite(parsed) ? parsed : 0;
}

function totalConnections(groups: any[]): number {
  return groups.reduce((sum, group) => sum + connectionCount(group), 0);
}

/**
 * Step 2 - has anything actually been read off those servers?
 *
 * Asked per source group, and only until one answers yes. A first-time installation
 * has one group, so this is one call; it is never asked at all unless step 1 is done.
 *
 * "Nothing collected" arrives as a refusal rather than as an empty list - the service
 * answers 4xx when it has nothing to show. That is an answer, so it is read as one: this
 * group has not been collected. Only a call that never gets a reply at all is unknown.
 */
async function anythingCollected(groups: any[]): Promise<boolean> {
  for (const group of groups) {
    const id = group?.id ?? group?.source_group_id;
    if (!id) continue;
    try {
      const payload = await post(GET_INFRA_INFO_SOURCE_GROUP, {
        pathParams: { sgId: id },
      });
      // What was collected is the list of nodes. cm-honeybee 0.7.0 answers every group with
      // `{ onpremiseInfraModel: { nodes: [...] } }` - an empty list when nothing was collected -
      // so the list itself is what is counted, not the object around it. It used to read
      // `servers`, which this version no longer sends, and every installation stayed on step 2.
      if (asArray(payload?.onpremiseInfraModel?.nodes).length > 0) return true;
    } catch (e: any) {
      // A refusal is a "no". Anything else - no reply, no status - is genuinely unknown.
      if (!e?.response?.status) throw e;
    }
  }
  return false;
}

/** Steps 3 and 4 - the same call, told apart by which side of the migration it describes. */
async function models(modelStage: 'source' | 'target'): Promise<any[]> {
  const payload = await post(GET_MODELS, {
    queryParams: { modelStage },
  });
  return asArray(payload);
}

/** Step 5 - a workflow exists, and it has been run at least once. */
async function anyRun(workflows: any[]): Promise<boolean> {
  for (const workflow of workflows) {
    const id = workflow?.id ?? workflow?.workflow_id;
    if (!id) continue;
    const payload = await post(GET_WORKFLOW_RUNS, { pathParams: { wfId: id } });
    if (asArray(payload).length > 0) return true;
  }
  return false;
}

/**
 * Work out the current step and publish it.
 *
 * Re-read whenever the data underneath may have moved - opening a screen, and after any
 * request that registers, collects, saves or runs something. It used to be read once and
 * kept, which left the guidance describing an installation that no longer existed: you
 * registered a source service, the list filled up in front of you, and the strip went on
 * saying nothing was registered until the page was reloaded by hand.
 */
export async function evaluateProgress(): Promise<void> {
  state.value = 'loading';
  const found: ProgressFacts = { ...EMPTY_FACTS };
  try {
    const groups = await sourceGroups();
    found.sourceServices = groups.length;
    found.connections = totalConnections(groups);
    facts.value = { ...found };

    /*
      Step 1 wants a group *and* somewhere to reach.

      A group with no connection is a folder: Collect has nothing to run against and no
      model can be made. Calling step 1 finished there sends the reader to Collect for a
      server they never registered.
    */
    if (groups.length === 0 || found.connections === 0) {
      current.value = 1;
      state.value = 'ready';
      return;
    }

    /*
      From here on, a failure understates rather than silences.

      Step 1 has already answered - source services exist - so no one can be greeted as a
      first-time visitor by mistake, which was the reason for saying nothing at all. What
      is left is the choice between naming a step the reader may have finished and naming
      none. The first is a hint they can walk past; the second leaves them with nothing.
    */
    try {
      found.collected = await anythingCollected(groups);
    } catch {
      found.collected = false;
    }
    facts.value = { ...found };
    if (!found.collected) {
      current.value = 2;
      state.value = 'ready';
      return;
    }

    const sourceModels = await models('source');
    found.sourceModels = sourceModels.length;
    facts.value = { ...found };
    if (sourceModels.length === 0) {
      current.value = 3;
      state.value = 'ready';
      return;
    }

    const targetModels = await models('target');
    found.targetModels = targetModels.length;
    facts.value = { ...found };
    if (targetModels.length === 0) {
      current.value = 4;
      state.value = 'ready';
      return;
    }

    const workflows = asArray(await post(LIST_WORKFLOW, {}));
    found.workflows = workflows.length;
    found.runs = workflows.length > 0 && (await anyRun(workflows));
    facts.value = { ...found };
    if (!found.runs) {
      current.value = 5;
      state.value = 'ready';
      return;
    }

    current.value = 'done';
    state.value = 'ready';
  } catch {
    // Unknown, not empty. Say nothing rather than guess.
    facts.value = { ...EMPTY_FACTS };
    state.value = 'failed';
  }
}

/**
 * Read again, and let callers that arrive together share the one reading.
 *
 * Registering a source service fires more than one request, and a screen may open while
 * one of those is still in the air. Without this they would each start their own pass and
 * the last to finish - not the last to start - would win.
 */
let inFlight: Promise<void> | null = null;

export function refreshProgress(): Promise<void> {
  if (inFlight) return inFlight;
  inFlight = evaluateProgress().finally(() => {
    inFlight = null;
  });
  return inFlight;
}
