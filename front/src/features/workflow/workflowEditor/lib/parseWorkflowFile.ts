/**
 * Reads a workflow from a JSON file the reader picked.
 *
 * Accepted shapes are the ones this console already produces or shows:
 *  - a saved workflow as cm-cicada returns it (View JSON → Export): `{ id, name, data: { description, task_groups } }`
 *  - a workflow template: `{ name, data: { task_groups } }`
 *  - a bare definition: `{ task_groups: [...] }`
 *
 * Only the structure the editor needs is checked here. Whether every task's values make sense
 * is left to the editor, which already reports references to tasks that never run and bodies it
 * cannot read once the definition is on the canvas.
 */

import { encodeBase64 } from '@/shared/utils/base64';

/** Larger than any workflow we have seen by two orders of magnitude, small enough to read at once. */
export const WORKFLOW_FILE_MAX_BYTES = 5 * 1024 * 1024;

export interface ImportedWorkflow {
  name: string;
  description: string;
  data: {
    description: string;
    task_groups: any[];
  };
}

export type ParseWorkflowFileResult =
  | { ok: true; workflow: ImportedWorkflow }
  | { ok: false; reason: string };

/** How many structural problems to list before summarising the rest. */
const MAX_LISTED_PROBLEMS = 3;

function isObject(value: unknown): value is Record<string, any> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function structuralProblems(taskGroups: any[]): string[] {
  const problems: string[] = [];
  taskGroups.forEach((group, gi) => {
    const where = `Task group ${gi + 1}`;
    if (!isObject(group)) {
      problems.push(`${where} is not an object.`);
      return;
    }
    if (typeof group.name !== 'string' || !group.name.trim()) {
      problems.push(`${where} has no name.`);
    }
    if (!Array.isArray(group.tasks) || group.tasks.length === 0) {
      problems.push(`${where} (${group.name ?? 'unnamed'}) has no tasks.`);
      return;
    }
    group.tasks.forEach((task: any, ti: number) => {
      const taskWhere = `Task ${ti + 1} in ${group.name ?? where}`;
      if (!isObject(task)) {
        problems.push(`${taskWhere} is not an object.`);
        return;
      }
      if (typeof task.name !== 'string' || !task.name.trim()) {
        problems.push(`${taskWhere} has no name.`);
      }
      if (typeof task.task_component !== 'string' || !task.task_component) {
        problems.push(
          `${taskWhere}${task.name ? ` (${task.name})` : ''} has no task_component.`,
        );
      }
    });
  });
  return problems;
}

const SCRIPT_COMPONENT = 'cicada_task_run_script';

/** True when the text is base64 that decodes back to itself, i.e. already in stored form. */
function isStoredBase64(text: string): boolean {
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(text) || text.length % 4 !== 0) {
    return false;
  }
  try {
    const decoded = decodeURIComponent(escape(atob(text)));
    return encodeBase64(decoded) === text;
  } catch {
    return false;
  }
}

/*
  A script task stores its script as base64 in `request_body.content`, and the editor decodes it on
  load. View JSON shows the script decoded so it can be read, and Export writes what View JSON shows,
  so an exported file carries plain text. Put it back into stored form, or the editor would decode
  plain text and show garbage. A file taken straight from the engine is already base64 and is kept.
*/
function encodeScriptContent(taskGroups: any[]): any[] {
  return taskGroups.map(group => {
    if (!isObject(group)) return group;
    const next: Record<string, any> = { ...group };
    if (Array.isArray(group.tasks)) {
      next.tasks = group.tasks.map((task: any) => {
        const raw = task?.spec?.request_body;
        if (
          task?.task_component !== SCRIPT_COMPONENT ||
          typeof raw !== 'string'
        ) {
          return task;
        }
        try {
          const body = JSON.parse(raw);
          if (
            typeof body?.content !== 'string' ||
            isStoredBase64(body.content)
          ) {
            return task;
          }
          body.content = encodeBase64(body.content);
          return {
            ...task,
            spec: { ...task.spec, request_body: JSON.stringify(body) },
          };
        } catch {
          return task;
        }
      });
    }
    if (Array.isArray(group.task_groups)) {
      next.task_groups = encodeScriptContent(group.task_groups);
    }
    return next;
  });
}

export function parseWorkflowFile(text: string): ParseWorkflowFileResult {
  if (!text.trim()) {
    return { ok: false, reason: 'The file is empty.' };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (e) {
    return {
      ok: false,
      reason: `The file is not valid JSON: ${(e as Error).message}`,
    };
  }
  if (!isObject(parsed)) {
    return {
      ok: false,
      reason: 'The file must hold a single workflow object.',
    };
  }

  const taskGroups = isObject(parsed.data)
    ? parsed.data.task_groups
    : parsed.task_groups;
  if (!Array.isArray(taskGroups)) {
    return {
      ok: false,
      reason:
        'No task_groups found. Use a file exported from a workflow (View JSON → Export) or a workflow template.',
    };
  }
  if (taskGroups.length === 0) {
    return { ok: false, reason: 'The workflow in the file has no tasks.' };
  }

  const problems = structuralProblems(taskGroups);
  if (problems.length) {
    const listed = problems.slice(0, MAX_LISTED_PROBLEMS).join(' ');
    const rest = problems.length - MAX_LISTED_PROBLEMS;
    return {
      ok: false,
      reason: rest > 0 ? `${listed} (and ${rest} more)` : listed,
    };
  }

  const description =
    (isObject(parsed.data) && typeof parsed.data.description === 'string'
      ? parsed.data.description
      : '') ||
    (typeof parsed.description === 'string' ? parsed.description : '');

  return {
    ok: true,
    workflow: {
      name: typeof parsed.name === 'string' ? parsed.name : '',
      description,
      data: { description, task_groups: encodeScriptContent(taskGroups) },
    },
  };
}

/** Reads a picked file and parses it. Size is checked before the file is read. */
export async function readWorkflowFile(
  file: File,
): Promise<ParseWorkflowFileResult> {
  if (file.size > WORKFLOW_FILE_MAX_BYTES) {
    return {
      ok: false,
      reason: `The file is larger than ${WORKFLOW_FILE_MAX_BYTES / 1024 / 1024} MB.`,
    };
  }
  try {
    return parseWorkflowFile(await file.text());
  } catch (e) {
    return {
      ok: false,
      reason: `The file could not be read: ${(e as Error).message}`,
    };
  }
}
