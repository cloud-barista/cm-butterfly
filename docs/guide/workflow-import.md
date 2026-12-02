# Importing a workflow from a file

A workflow can be saved to a JSON file and brought back — to keep a copy, to move it to another Cloud-Migrator, or to start a new workflow from one that already works.

---

## Saving a workflow to a file

1. Open **Workflow Management → Workflows** and select the workflow. Its **Run Status** screen opens.
2. Press **View JSON**, then **↓ Export** at the top of the JSON view. A `workflow-<date>.json` file is downloaded.

The file holds the workflow's definition: its description and its tasks with their values. Script tasks are written in readable form.

## Starting a new workflow from a file

1. On **Workflows**, press **Import** and pick the file.
2. The workflow editor opens with the tasks from the file on the canvas. Nothing is saved yet.
3. Enter a **Workflow Name**, check the tasks, and press **Save**. A new workflow is created; the one the file came from is not touched.

If the file cannot be used, the reason is shown next to the Import button and the editor does not open.

## Replacing the tasks in the editor

The editor has an **Import** button too, in the row with the name and template:

- in a workflow started from the list (**Add** or **Import**), and
- when editing a workflow that has not been run.

If tasks are already on the canvas, it asks first: **Replace the canvas with the imported workflow?** Nothing is saved until you press **Save**. When editing an existing workflow, its name and description stay; only the tasks change.

It is not offered on a workflow made from a target model (**Make Workflow**), because that canvas is built around the chosen model.

## Files that can be imported

| File | Accepted |
| --- | --- |
| A workflow exported from View JSON | Yes |
| A saved workflow as the engine returns it (`id`, `name`, `data`) | Yes — the name is used if you have not typed one |
| A workflow template | Yes |
| Anything else | No — the reason is shown |

| Message | Meaning |
| --- | --- |
| The file is not valid JSON | The file is broken or is not JSON |
| No task_groups found | The JSON is not a workflow |
| The workflow in the file has no tasks | There is nothing to put on the canvas |
| Task group … has no name / Task … has no task_component | The definition is incomplete |
| The file is larger than 5 MB | Workflows are far smaller; this is not a workflow file |

A workflow can arrive with values that do not fit — a reference to a task that does not run first, for example. The editor then shows the same notice as for any workflow opened that way; see [Using a previous task's result in the next one](workflow-task-reference.md#this-workflow-has-values-that-will-not-work).

---

## Related

- [Using a previous task's result in the next one](workflow-task-reference.md)
- [Reading the run status screen](workflow-run-status.md)
