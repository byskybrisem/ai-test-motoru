# Task board

src/tasks.js keeps the life cycle of a task on our team board.

A new task is created with `createTask(title)`. The title must not be empty: an empty title is rejected with an error. A new task starts in the "open" state.

`startTask` moves an open task to "in progress". Only open tasks can be started.

`finishTask` moves a task that is in progress to "done". A task that is still open cannot be finished directly.

Done tasks are final. `reopenTask` refuses to reopen a task that is done; it only reopens tasks that are in progress, putting them back to "open".
