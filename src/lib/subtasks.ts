export type Step = { id: string; title: string; done: boolean; position?: number };

export function subtaskChanges(original: Step[], draft: Step[]) {
  const previous = new Map(original.map((step) => [step.id, step]));
  const changed = draft.flatMap(({ id, title, done }, position) => {
    const old = previous.get(id);
    previous.delete(id);
    return old && old.title === title && old.done === done && old.position === position
      ? []
      : [{ id, title, done, position }];
  });
  return { changed, removed: [...previous.keys()] };
}
