/**
 * How the documents of Webmarks relate to bookmarks in the own format of a
 * storage. See https://github.com/solid-contrib/data-modules, bookmarks/.
 */
const FIELDS = ['url', 'title', 'description', 'tags', 'createdAt'];
// Webmarks or remoteStorage.js can make these again.
const OWN_FIELDS = ['@context', 'id', 'updatedAt'];

const isBlank = value => value === undefined || value === null || value === '' ||
  (Array.isArray(value) && value.length === 0);

/** Native bookmarks can only be about a web page. Webmarks itself accepts any text. */
export function isWebAddress(url) {
  try {
    return /^https?:\/\//i.test(url) && Boolean(new URL(url));
  } catch (error) {
    return false;
  }
}

/** The fields of a document that have a value and a place in a native bookmark. */
export function toRecord(doc, backend) {
  let record = {};
  FIELDS.forEach(name => {
    if (!isBlank(doc[name])) { record[name] = doc[name]; }
  });
  // Atomic keeps the time itself, and refuses one from an app.
  if (backend === 'atomic') { delete record.createdAt; }
  return record;
}

/** Whether a document has something that native bookmarks have no place for, such as a thumbnail. */
export function hasMore(doc) {
  return Object.keys(doc).some(name => !FIELDS.includes(name) && !OWN_FIELDS.includes(name) && !isBlank(doc[name]));
}

/** Whether a bookmark can become a native one without losing anything. */
export function isMovable({ url, createdAt, hasMore }, backend) {
  return !hasMore && isWebAddress(url) && (backend !== 'atomic' || isBlank(createdAt));
}

/** The properties of the bookmark model for an entry of `session.current.list()`. */
export function toProperties({ id, nativeId, record, unsent, error }) {
  let { url, title, description, tags, createdAt, updatedAt } = record;
  // Saving sets both, so only a later time means that somebody changed it.
  let changed = createdAt && updatedAt && new Date(updatedAt) - new Date(createdAt) > 60000;
  return {
    id, nativeId, url, title: title || url, description: description || '', tags: tags || null,
    createdAt: createdAt || null, updatedAt: changed ? updatedAt : null,
    isNative: true, unsent: Boolean(unsent), saveError: error || null
  };
}

/** What a person changed in the form. The rest may have been changed elsewhere in the meantime. */
export function changedFields(before, after) {
  let changes = {};
  ['url', 'title', 'description', 'tags'].forEach(name => {
    if (JSON.stringify(before[name] || '') !== JSON.stringify(after[name] || '')) {
      changes[name] = isBlank(after[name]) ? undefined : after[name];
    }
  });
  return changes;
}
