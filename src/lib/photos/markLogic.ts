// One-key marking. The keys are the first letters of the collection's hiding tags, so a new hiding tag gets
// its key without a second table here.

export const markKeys = (tags: readonly string[]): { key: string; tag: string }[] =>
	tags.map((tag) => ({ key: tag[0], tag }));

/** Toggle for a whole selection: take the tag off only when every item already has it, else put it on. */
export const markMode = (itemTags: readonly (readonly string[])[], tag: string): 'add' | 'remove' =>
	itemTags.length > 0 && itemTags.every((t) => t.includes(tag)) ? 'remove' : 'add';
