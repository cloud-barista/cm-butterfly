# Using a previous task's result in the next one

A workflow runs tasks in order. Often the task you are configuring needs a value
that an earlier task produced — the network a previous step created, the model a
lookup returned, the id a migration handed back. Rather than copying that value
in by hand, you point at it, and the value is filled in when the workflow runs.

This guide covers how to do that on screen.

---

## Before you start

**You can only take a value from a task that runs before the one you are
editing.** A task that runs later has not produced anything yet, so there is
nothing to take. The editor only offers the ones that qualify.

"Before" follows the arrows, not the position on screen:

| Shape | What the last task can use |
| --- | --- |
| `A → B → C` | `C` can use `A` and `B` |
| `A ┐`<br>`B ┘→ C` (two paths joining) | `C` can use **both** `A` and `B` |
| `A → B` and `X → Y` side by side, never joining | `B` can use `A` only. `X` and `Y` are unrelated to it |

---

## Two ways to fill the body

In Task Configuration, right under **Body Parameters**, you choose where the
request body comes from. The **?** next to the heading shows a short reminder of
the two choices and links back to this guide.

### Fill in fields (the usual choice)

The property table stays as it is. Each field can be typed in directly, or
filled from a previous task — field by field, mixed freely. Most of the time
this is what you want.

### Take from an earlier task

The entire body becomes one previous task's result. There are no fields to edit,
because the body is replaced wholesale. Use this when the earlier task returns
exactly the shape this task expects — migration steps often line up this way.

Choosing it lights up the tasks that run before this one, on the canvas and in
the list that opens. Then:

- press the **task name** to pass its whole result, or
- press a **value under it** to pass just that part.

Either way the body is replaced — the choice is only how much of the result goes
across. The panel then lists **what will actually be passed** (Value passed, Type,
Example) so you can see what the task will send. **Pick again** chooses another
task or value.

To back out, press **Stop picking**, choose *Fill in fields*, press **Cancel** in
the list, or press Esc.

> If nothing runs before this task, this option is switched off and the panel
> says so.

---

## What is actually saved

The workflow does not store the value — it stores **where to get it**. Following one value through makes the rest of this guide easier to read.

Say an earlier task named `source` returns this:

```json
{ "id": "example-001",
  "name": "sample-record",
  "payload": { "tag": "demo", "value": 42 } }
```

There are three ways the next task can receive it, and the two choices under Body Parameters decide which one you get.

| What you choose | What is stored | What the task receives |
| --- | --- | --- |
| **Take from an earlier task**, task name pressed | `source` | the entire response |
| **Take from an earlier task**, one value pressed | `source.$.payload` | `{"tag":"demo","value":42}` |
| **Fill in fields** | `{"picked":"${source.$.id}"}` | `{"picked":"example-001"}` |

The first two **replace the body outright** — that is why there are no fields left to edit. The third **keeps the body you built** and swaps in a value where you asked for one.

### Why a whole object may not fit a text field

Filling a field is a text substitution: the reference is swapped for the value where it sits. A piece of text drops in cleanly. A whole object does not — it arrives carrying its own quotes, which close the field's quotes early and leave the body malformed. The task then fails when the workflow runs.

That is what the **Type** line checks. When the value and the field do not fit, **Apply** is switched off and the list says why — pick a value of the field's type, or type the field in directly. Letting it through would only move the failure to the run, with nothing on screen in between.

### Passing a whole object or list into one field

A text or number field takes *one value out of* an earlier task. A field that holds an object or a list has its own button instead — **Take this whole object from an earlier task** or **Take this whole list from an earlier task** — and takes a whole object or list, including a task's whole result (press the task name). To replace the entire body with a result, switch to **Take from an earlier task**.

---

## Picking a value

There are three ways in. They do the same thing — use whichever suits you.

### From the field

Each field has a small target button. Press it and the value list opens for that
field. You can also drag that button onto a task on the canvas to open that
task's values straight away.

### From the canvas

Choose **Take from an earlier task** under Body Parameters. The tasks you are
allowed to pick light up and their names appear; the rest fade. Click one and its
values open. The list then says **Showing *task* — picked on the canvas**;
**Show all earlier tasks** brings the others back.

This is usually the fastest when you know *which task* has the value but not what
it is called.

### From the list

The list that opens alongside holds the same tasks with their values, searchable
by name. Use it when the canvas is crowded or the task names are hard to read.

---

## The value list

The list is titled **Pick a value — *field*** when it fills one field, and
**Pick what to pass** when it replaces the whole body.

Every previous task is laid out at once, not one at a time behind a selector.
You often do not know which task produces the value you want, so the search box
runs across all of them.

Each row shows the field, its type, and an example where one is available.

| What you see | What it means |
| --- | --- |
| **Value to be saved** | The reference that will be stored. This is what the workflow keeps |
| **Type** | `picked type → field type`, marked **fits**, **does not fit** or **cannot tell**. **does not fit** switches **Apply** off |
| A note under it | *If the path matches more than one item, a list arrives* — shown when the path can match several items |
| **Enter a reference directly** | One box for the reference itself: `task_name` for the whole result, `task_name.$.path` for one value. Folded away until you need it |

### When a task shows no values

Some tasks do not describe what they return — ones assembled by hand, and APIs
whose successful response has no body. The list says so for that task, and you
can enter a reference directly instead.

### Entering a reference directly

The box takes the reference in the same one-line form the engine reads, split
at the first dot into the task name and the path in its result:

| You type | What it means |
| --- | --- |
| `task_name` | that task's whole result |
| `task_name.$.path` | one value of it |
| `${task_name.$.path}` | the same, in the form a field stores it |

**Value to be saved** shows what will be stored before you apply it. A text field
in **Fill in fields** also accepts `${task_name.$.path}` typed straight into it.

### About the examples

An example is only shown when the task itself provides one. **Where there is no
example the column is left empty on purpose** — filling it with a placeholder
would read as "this is the value you will get", which is not something anyone can
promise before the workflow runs.

---

## Once a field is filled from another task

The field stops being a text box and shows the reference instead:

```
targetInfra.vNetId    ⛓ vnet_create ▸ $.id     ✎ ✕
```

It cannot be typed into. A reference is ordinary text underneath, and one stray
keystroke would break it with nothing on screen to say so — so changing it is
deliberate:

- **✎** opens the value list again, on the same field
- **✕** clears it and gives you an empty box back

A `Multiple` badge on it means the path can match more than one item, so a list
may arrive. A **check this** mark appears on a field the editor adjusted when the
workflow was opened (see the next section).

Different fields can point at different tasks. Mixing typed values and references
in the same body is normal.

---

## "This workflow has values that will not work"

This appears when you open a workflow that reads a task which does not run
first, or whose values are in the wrong form for their fields (a number written
as text, for example). The editor cannot produce one of these — it only ever
offers tasks that run before and values that fit. A definition that came from an
import, another tool, or a hand-edited file can.

If a task's body cannot be read at all, the title is **Part of this workflow
could not be read** instead; fix that one as JSON.

Such a workflow **will fail when run**: at that moment there is no result to
take.

The notice lists every one — which task, which field, and what it points at. The
fields themselves are marked in red where they sit. Open each one and pick a
value from a task that runs first.

| Button | What it does |
| --- | --- |
| **Put them right** | Converts values that are only in the wrong form and marks those fields **check this**. Shown only when every problem can be fixed this way |
| **Fix it as JSON** | Leaves the editor for the JSON view of the workflow |
| **Continue editing** | Closes the notice and leaves the fields marked |

Saving is not blocked. You may be part way through rewiring, and being unable to
save would leave an imported workflow impossible to work on.

---

## Things worth knowing

**A path that matches nothing fails the task.** The value list shows what a task
*says* it returns, which cannot prove the value will be there in a particular
run. If a path finds nothing at run time, that task fails.

**A whole object will not fit a text field.** The type check switches **Apply**
off rather than letting it through to fail at run time. If what a task describes
differs from what it really sends, type the reference into the field directly.

**A task name cannot contain a dot.** References split the task name from the
path at the first dot, so a dot in the name breaks them.

**Removing an arrow can strip a value of its source.** If you disconnect tasks so
that one no longer runs before another, references between them stop being valid
and are flagged.

---

## Related

- [Importing a workflow from a file](workflow-import.md)
- [Running workflow tasks in parallel](workflow-parallel-steps.md)
- [Reading the run status screen](workflow-run-status.md)
