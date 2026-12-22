export function createTask(title) {
  if (typeof title !== "string" || !title.trim()) throw new Error("a task needs a title");
  return { title, status: "open" };
}

export function startTask(task) {
  if (task.status !== "open") throw new Error("only open tasks can be started");
  return { ...task, status: "in progress" };
}

export function finishTask(task) {
  if (task.status !== "in progress") throw new Error("only tasks in progress can be finished");
  return { ...task, status: "done" };
}

export function reopenTask(task) {
  if (task.status !== "in progress") throw new Error("this task cannot be reopened");
  return { ...task, status: "open" };
}
