const fields = ['url', 'title', 'description', 'tags', 'thumbnail'];

/** Whether two saved bookmarks say the same, whenever they were saved. */
export default function sameBookmark(a, b) {
  if (!a || !b) { return !a && !b; }

  let content = bookmark => JSON.stringify(fields.map(name => {
    let value = bookmark[name];
    return !value || value.length === 0 ? null : value;
  }));

  return content(a) === content(b);
}
