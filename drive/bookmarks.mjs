const core = 'https://atomicdata.dev/properties/';
const parent = core + 'parent';
const isA = core + 'isA';
const name = core + 'name';
const description = core + 'description';
const prefix = 'webmarks-bookmark/v1:';

export function bookmarkUrl(input) {
  const parsed = new URL(input);
  if (!['https:', 'http:'].includes(parsed.protocol) || parsed.username || parsed.password) {
    throw new Error('Enter an HTTP or HTTPS URL without credentials.');
  }
  return parsed.href;
}

export async function openBookmarks(store) {
  const { table, rowClass } = await store.getData();
  if (!table || !rowClass) throw new Error('Webmarks needs a bookmarks table.');

  function read(row) {
    if (row.error) throw new Error('Atomic could not read a bookmark.');
    const payload = row.get(description);
    if (row.get(parent) !== table || !row.get(isA)?.includes(rowClass) ||
        typeof payload !== 'string' || !payload.startsWith(prefix)) return;
    return { ...JSON.parse(payload.slice(prefix.length)), id: row.subject, title: row.get(name) };
  }

  async function find(id) {
    const row = await store.getResource(id);
    const bookmark = read(row);
    if (!bookmark) throw new Error('This bookmark is outside the Webmarks table.');
    return { row, bookmark };
  }

  return {
    confirmDelete: title => store.ui.confirm({ title, danger: true }),

    archive: {
      async getAll() {
        const pageSize = 100;
        const bookmarks = [];
        for (let page = 0; ; page++) {
          const ids = await store.query({ property: parent, value: table, page, pageSize });
          const rows = await store.getMany(ids);
          bookmarks.push(...rows.map(read).filter(Boolean));
          if (ids.length < pageSize) break;
        }
        return bookmarks;
      },
      async remove(id) {
        const { row } = await find(id);
        await row.destroy();
      },
    },

    async save(id, { title, url, description: notes = '', tags = [], createdAt }) {
      const existing = id ? await find(id) : undefined;
      const now = new Date().toISOString();
      const data = {
        url: bookmarkUrl(url),
        description: notes,
        tags,
        createdAt: existing?.bookmark.createdAt || createdAt || now,
        ...(existing && { updatedAt: now }),
      };
      const propVals = { [name]: title, [description]: prefix + JSON.stringify(data) };
      if (existing) {
        existing.row.set(name, propVals[name]);
        existing.row.set(description, propVals[description]);
        await existing.row.save();
      } else {
        const subject = await store.newResource({ parent: table, isA: [rowClass], propVals });
        id = subject?.subject ?? subject;
        if (typeof id !== 'string') throw new Error('Atomic did not return the saved bookmark.');
      }
      return { id, title, ...data };
    },
  };
}
