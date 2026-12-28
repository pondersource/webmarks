const core = 'https://atomicdata.dev/properties/';
const parent = core + 'parent';
const isA = core + 'isA';
const name = core + 'name';
const description = core + 'description';
const prefix = 'webmarks-bookmark/v1:';

function element(tag, text) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  return node;
}

function httpUrl(value) {
  const url = new URL(value);
  if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) {
    throw new Error('Enter an HTTP or HTTPS URL without credentials.');
  }
  return url.href;
}

/** Tags are one text column, as they are typed in the form. */
function splitTags(text) {
  return [...new Set(text.split(',').map(tag => tag.trim()).filter(Boolean))];
}

function isWebLink(value) {
  try {
    return Boolean(httpUrl(value));
  } catch {
    return false;
  }
}

/** The columns `app-schema` in the Atomic catalog declares for a bookmark. */
const columnNames = ['url', 'notes', 'tags', 'created-at'];

async function bookmarkTable(store) {
  const {table, rowClass} = await store.getData();
  if (!table || !rowClass) throw new Error('Webmarks needs a bookmarks table.');
  const columns = (await store.getColumns?.(rowClass)) ?? {};
  // An older Atomic makes no columns. Then a bookmark stays JSON in the
  // description, as version 0.1.0 saved it.
  const typed = columnNames.every(column => columns[column]);

  function belongs(row) {
    return row.get(parent) === table && row.get(isA)?.includes(rowClass);
  }

  /** What version 0.1.0 saved, `undefined` for a row without it. */
  function savedAsText(row) {
    const data = row.get(description);
    if (typeof data !== 'string' || !data.startsWith(prefix)) return;
    const {url, description: notes, tags, createdAt} = JSON.parse(data.slice(prefix.length));
    return {
      url,
      notes,
      tags: Array.isArray(tags) ? tags.join(', ') : undefined,
      'created-at': Date.parse(createdAt) || undefined
    };
  }

  function read(row) {
    const bookmark = {title: row.get(name) || '', subject: row.subject};
    let old;
    try {
      old = savedAsText(row);
    } catch {
      return {...bookmark, url: '', notes: '', tags: [], broken: true};
    }
    // Without columns only a row this app saved is known to be a bookmark.
    if (!old && !typed) return;
    const value = column => (columns[column] && row.get(columns[column])) ?? old?.[column];
    return {
      ...bookmark,
      url: value('url') || '',
      notes: value('notes') || '',
      tags: splitTags(value('tags') || ''),
      createdAt: value('created-at'),
      old: Boolean(old)
    };
  }

  /** Puts `bookmark` in `row`: its columns, and no JSON next to them. */
  function fill(row, {title, url, notes, tags, createdAt}) {
    row.set(name, title);
    const values = {url, notes, tags: tags.join(', '), 'created-at': createdAt};
    for (const [column, value] of Object.entries(values)) {
      if (value) row.set(columns[column], value);
      else if (row.get(columns[column]) !== undefined) row.remove(columns[column]);
    }
    if (row.get(description)?.startsWith(prefix)) row.remove(description);
  }

  function asText({url, notes, tags, createdAt}) {
    return prefix + JSON.stringify({
      url, description: notes, tags, createdAt: new Date(createdAt ?? Date.now()).toISOString()
    });
  }

  async function rows() {
    // Leaves out the saved views of the table, which are its children too.
    if (store.getRows) return store.getRows({table, rowClass});
    const subjects = await store.query({property: parent, value: table});
    if (subjects.length >= 500) throw new Error('This version supports fewer than 500 rows.');
    const found = [];
    for (let offset = 0; offset < subjects.length; offset += 100) {
      found.push(...await store.getMany(subjects.slice(offset, offset + 100)));
    }
    return found.filter(row => !row.error && belongs(row));
  }

  async function own(subject) {
    const row = await store.getResource(subject);
    if (row.error || !belongs(row)) throw new Error('This bookmark is outside the Webmarks table.');
    return row;
  }

  return {
    async list() {
      const bookmarks = (await rows()).map(read).filter(Boolean);
      return bookmarks.sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0));
    },
    /**
     * Moves what version 0.1.0 saved into the columns. A row that cannot be
     * saved, for example by someone who may only read, stays readable as it is.
     */
    async moveToColumns() {
      if (!typed) return;
      for (const row of await rows()) {
        const bookmark = read(row);
        if (!bookmark.old) continue;
        fill(row, bookmark);
        try {
          await row.save();
        } catch {
          return;
        }
      }
    },
    async save({subject, ...bookmark}) {
      if (!subject) {
        const {title, url, notes, tags, createdAt} = bookmark;
        const values = {url, notes, tags: tags.join(', '), 'created-at': createdAt};
        const propVals = typed
          ? Object.fromEntries(Object.entries(values)
              .filter(([, value]) => value)
              .map(([column, value]) => [columns[column], value]))
          : {[description]: asText(bookmark)};
        await store.newResource({parent: table, isA: [rowClass], propVals: {[name]: title, ...propVals}});
        return;
      }
      const row = await own(subject);
      if (typed) fill(row, bookmark);
      else {
        row.set(name, bookmark.title);
        row.set(description, asText(bookmark));
      }
      await row.save();
    },
    async remove(subject) {
      await (await own(subject)).destroy();
    }
  };
}

export async function view({root, store}) {
  const table = await bookmarkTable(store);
  const style = element('style', `
    .webmarks { max-width: 56rem; margin: auto; padding: 1.25rem; font: 1rem system-ui; }
    .webmarks fieldset, .webmarks ul { display: grid; gap: .65rem; }
    .webmarks ul { padding: 0; list-style: none; }
    .webmarks li { border-block-start: 1px solid #8886; padding-block: .7rem; }
    .webmarks label, .webmarks input, .webmarks textarea { display: block; width: 100%; box-sizing: border-box; }
    .webmarks input, .webmarks textarea, .webmarks button { font: inherit; padding: .4rem; }
    .webmarks button { margin: .25rem .5rem .25rem 0; }
    .webmarks .link { display: block; padding: 0; border: 0; background: none; color: LinkText; text-align: start; text-decoration: underline; overflow-wrap: anywhere; cursor: pointer; }
    .webmarks h2 { margin: 0 0 .5rem; font-size: 1.1rem; }
    .webmarks p { overflow-wrap: anywhere; }
  `);
  const main = element('main');
  main.className = 'webmarks';
  const fields = element('fieldset');
  fields.append(element('legend', 'Bookmark'));
  const inputs = {};
  for (const [key, label, tag] of [
    ['title', 'Title', 'input'], ['url', 'URL', 'input'],
    ['notes', 'Notes', 'textarea'], ['tags', 'Tags (comma-separated)', 'input']
  ]) {
    const wrapper = element('label', label);
    inputs[key] = element(tag);
    wrapper.append(inputs[key]);
    fields.append(wrapper);
  }
  inputs.url.type = 'url';
  const save = element('button', 'Add bookmark');
  save.type = 'button';
  const cancel = element('button', 'Cancel edit');
  cancel.type = 'button';
  fields.append(save, cancel);

  const filterLabel = element('label', 'Filter bookmarks');
  const filter = element('input');
  filter.type = 'search';
  filterLabel.append(filter);
  const list = element('ul');
  const status = element('p');
  status.setAttribute('role', 'status');
  main.append(element('h1', 'Webmarks'), fields, status, filterLabel, list);
  root.replaceChildren(style, main);

  let bookmarks = [];
  let editing;
  let busy = false;

  function edit(bookmark) {
    editing = bookmark;
    for (const input of Object.values(inputs)) input.value = '';
    cancel.hidden = !bookmark;
    save.textContent = bookmark ? 'Save bookmark' : 'Add bookmark';
    if (bookmark) {
      for (const key of ['title', 'url', 'notes']) inputs[key].value = bookmark[key];
      inputs.tags.value = bookmark.tags.join(', ');
      inputs.title.focus();
    }
  }

  /** The frame opens no tabs itself, so the host does. Older ones cannot. */
  function link(url, title) {
    if (store.ui?.openExternal && isWebLink(url)) {
      const open = element('button', url);
      open.className = 'link';
      open.setAttribute('aria-label', 'Open ' + title);
      open.addEventListener('click', () => {
        store.ui.openExternal(httpUrl(url)).catch(error => { status.textContent = error.message; });
      });
      return open;
    }
    const field = element('input');
    field.readOnly = true;
    field.value = url;
    field.setAttribute('aria-label', 'Saved URL for ' + title);
    field.addEventListener('focus', () => field.select());
    return field;
  }

  function render() {
    const needle = filter.value.trim().toLocaleLowerCase();
    list.replaceChildren();
    for (const bookmark of bookmarks) {
      const {url, notes, tags, subject, broken} = bookmark;
      const title = bookmark.title || url || 'Untitled';
      if (![title, url, notes, ...tags].join(' ').toLocaleLowerCase().includes(needle)) continue;
      const item = element('li');
      const change = element('button', 'Edit');
      change.addEventListener('click', () => { if (!busy) edit(bookmark); });
      const remove = element('button', 'Delete');
      remove.addEventListener('click', () => {
        if (busy || !window.confirm('Delete this bookmark?')) return;
        run(async () => {
          await table.remove(subject);
          if (editing?.subject === subject) edit();
        }, 'Bookmark deleted.');
      });
      item.append(element('h2', title));
      if (broken) {
        item.append(element('p', 'The saved data of this bookmark cannot be read.'), remove);
        list.append(item);
        continue;
      }
      if (url) item.append(link(url, title));
      if (notes) item.append(element('p', notes));
      if (tags.length) item.append(element('p', tags.join(', ')));
      item.append(change, remove);
      list.append(item);
    }
    if (!list.children.length) list.append(element('li', 'No matching bookmarks.'));
  }

  async function run(operation, message) {
    if (busy) return;
    busy = true;
    fields.disabled = true;
    status.textContent = '';
    try {
      await operation();
      bookmarks = await table.list();
      render();
      status.textContent = message;
    } catch (error) {
      status.textContent = error.message;
    } finally {
      busy = false;
      fields.disabled = false;
    }
  }

  cancel.addEventListener('click', () => edit());
  filter.addEventListener('input', render);
  function saveBookmark() {
    run(async () => {
      const title = inputs.title.value.trim();
      if (!title) throw new Error('Enter a title.');
      await table.save({
        subject: editing?.subject,
        title,
        url: httpUrl(inputs.url.value),
        notes: inputs.notes.value,
        tags: splitTags(inputs.tags.value),
        createdAt: editing ? editing.createdAt : Date.now()
      });
      edit();
    }, 'Bookmark saved.');
  }
  save.addEventListener('click', saveBookmark);
  for (const input of [inputs.title, inputs.url, inputs.tags]) {
    input.addEventListener('keydown', event => {
      if (event.key === 'Enter' && !event.isComposing) {
        event.preventDefault();
        saveBookmark();
      }
    });
  }

  edit();
  await run(() => table.moveToColumns(), '');
}
