const core = 'https://atomicdata.dev/properties/';
const parent = core + 'parent';
const isA = core + 'isA';
const name = core + 'name';
const description = core + 'description';
const prefix = 'webmarks-bookmark/v1:';
const pageSize = 100;

export function bookmarkUrl(input) {
  const url = new URL(input.trim());
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) {
    throw new Error('Enter an HTTP or HTTPS URL without credentials.');
  }
  return url.href;
}

export async function openArchive(store) {
  const { table, rowClass } = await store.getData();
  if (!table || !rowClass) throw new Error('Webmarks needs a bookmarks table.');

  function read(row) {
    if (!row || row.error) throw new Error('Could not read the bookmark.');
    if (row.get(parent) !== table || !row.get(isA)?.includes(rowClass)) return;
    const data = row.get(description);
    if (typeof data !== 'string' || !data.startsWith(prefix)) return;
    return { ...JSON.parse(data.slice(prefix.length)), title: row.get(name), id: row.subject };
  }

  async function getAll() {
    const bookmarks = [];
    const seen = new Set();
    for (let page = 0; ; page++) {
      const subjects = await store.query({ property: parent, value: table, page, pageSize });
      if (!subjects.length) break;
      for (const subject of subjects) {
        if (seen.has(subject)) throw new Error('The bookmarks changed while loading. Reopen Webmarks.');
        seen.add(subject);
      }
      const rows = await store.getMany(subjects);
      bookmarks.push(...rows.map(read).filter(Boolean));
      if (subjects.length < pageSize) break;
    }
    return bookmarks;
  }

  async function getRow(id) {
    const row = await store.getResource(id);
    if (!read(row)) throw new Error('This item is outside the bookmarks table.');
    return row;
  }

  return {
    getAll,
    async save(bookmark) {
      const { id, title, createdAt, description: notes = '', tags = [] } = bookmark;
      const url = bookmarkUrl(bookmark.url);
      const data = { url, description: notes, tags: [...new Set(tags)], createdAt: createdAt || new Date().toISOString() };
      const propVals = { [name]: title, [description]: prefix + JSON.stringify(data) };
      if (!id) {
        const row = await store.newResource({ parent: table, isA: [rowClass], propVals });
        return { ...data, title, id: row.subject };
      }
      const row = await getRow(id);
      for (const [property, value] of Object.entries(propVals)) row.set(property, value);
      await row.save();
      return { ...data, title, id };
    },
    async remove(id) {
      const row = await getRow(id);
      await row.destroy();
    },
  };
}
