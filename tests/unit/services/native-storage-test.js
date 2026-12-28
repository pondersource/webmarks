import { module, test } from 'qunit';
import { setupTest } from 'ember-qunit';
import Bookmark from 'webmarks/models/bookmark';

const url = 'https://example.org/one';

/** The archive of remotestorage-module-bookmarks, in memory. */
function fakeArchive(docs = []) {
  let stored = new Map(docs.map(doc => [doc.id, doc]));
  let idForUrl = address => 'id of ' + address;
  return {
    stored,
    client: { getObject: async path => stored.get(path.replace('archive/', '')) },
    onArchiveChange() {},
    archive: {
      idForUrl,
      getAll: async () => [...stored.values()],
      async store(doc) {
        doc.id = idForUrl(doc.url);
        doc[doc.createdAt ? 'updatedAt' : 'createdAt'] = '2026-12-28T10:00:00.000Z';
        stored.set(doc.id, doc);
        return doc;
      },
      async remove(id) { stored.delete(id); }
    }
  };
}

/** A session of @pondersource/bookmarks-native, in memory. */
function fakeSession(backend, { refuse = () => false } = {}) {
  let entries = [];
  return {
    backend,
    entries,
    sync: async () => {},
    current: {
      list: async () => entries.map(entry => Object.assign({}, entry)),
      async create(record) { entries.push({ id: 'new:' + entries.length, record, unsent: true }); },
      async update(id, changes) {
        let entry = entries.find(item => item.id === id);
        entry.record = JSON.parse(JSON.stringify(Object.assign({}, entry.record, changes)));
      },
      async delete(id) { entries.splice(entries.findIndex(item => item.id === id), 1); },
      async adopt(record) {
        if (refuse(record)) { throw new Error('refused'); }
        entries.push({ id: 'new:' + entries.length, nativeId: 'https://pod.example/' + entries.length, record });
      }
    }
  };
}

const doc = (address, fields) => Object.assign({
  id: 'id of ' + address, url: address, title: 'Title', description: '', createdAt: '2026-01-01T10:00:00.000Z'
}, fields);

module('Unit | Service | storage with native bookmarks', function(hooks) {
  setupTest(hooks);

  hooks.beforeEach(function() {
    this.start = async (session, docs) => {
      let bookmarks = fakeArchive(docs);
      let service = this.owner.lookup('service:storage');
      service.setProperties({ session, remoteStorage: { bookmarks }, nativeStatus: { connected: true } });
      await service.getBookmarks();
      return { service, stored: bookmarks.stored };
    };
    this.edit = async (service, id, fields) => {
      let route = this.owner.lookup('route:archive/edit');
      let controller = this.owner.lookup('controller:archive/edit');
      route.setupController(controller, await service.getBookmark(id));
      Object.keys(fields).forEach(name => controller.model.set(name, fields[name]));
      return service.storeBookmark(controller.model);
    };
  });

  test('new bookmarks go to the archive on a storage without a format of its own', async function(assert) {
    let { service, stored } = await this.start({ current: undefined });
    await service.storeBookmark(Bookmark.create({ isNew: true, url, title: 'One', tags: 'a, b' }));

    assert.deepEqual(stored.get('id of ' + url).tags, ['a', 'b']);
    assert.deepEqual(service.archiveBookmarks.mapBy('isNative'), [false]);
    assert.equal(service.movableCount, 0);
  });

  test('new bookmarks become native ones on Solid', async function(assert) {
    let session = fakeSession('solid');
    let { service, stored } = await this.start(session);
    await service.storeBookmark(Bookmark.create({ isNew: true, url, title: 'One', tags: 'a, b' }));

    assert.equal(stored.size, 0);
    let { createdAt, ...record } = session.entries[0].record;
    assert.ok(createdAt);
    assert.deepEqual(record, { url, title: 'One', tags: ['a', 'b'] });
    assert.deepEqual(service.archiveBookmarks.mapBy('unsent'), [true]);
    assert.deepEqual(service.getTagListCache(), ['a', 'b']);
  });

  test('Atomic gets no date, because it refuses one', async function(assert) {
    let session = fakeSession('atomic');
    let { service } = await this.start(session);
    await service.storeBookmark(Bookmark.create({ isNew: true, url, title: 'One' }));

    assert.deepEqual(session.entries[0].record, { url, title: 'One' });
  });

  test('an address that native bookmarks can not hold goes to the archive', async function(assert) {
    let session = fakeSession('solid');
    let { service, stored } = await this.start(session);
    await service.storeBookmark(Bookmark.create({ isNew: true, url: 'example.org', title: 'One' }));

    assert.equal(session.entries.length, 0);
    assert.ok(stored.has('id of example.org'));
    assert.equal(service.movableCount, 0);
  });

  test('saving an address again changes the bookmark that is there', async function(assert) {
    let session = fakeSession('solid');
    let other = 'https://example.org/two';
    let { service, stored } = await this.start(session, [doc(other, { thumbnail: 'data:' })]);
    await service.storeBookmark(Bookmark.create({ isNew: true, url, title: 'One', description: 'Kept' }));
    await service.storeBookmark(Bookmark.create({ isNew: true, url, title: 'Again' }));
    await service.storeBookmark(Bookmark.create({ isNew: true, url: other, title: 'Again' }));

    assert.equal(session.entries.length, 1);
    assert.equal(session.entries[0].record.title, 'Again');
    assert.equal(session.entries[0].record.description, 'Kept');
    assert.equal(stored.get('id of ' + other).title, 'Again');
    assert.equal(stored.get('id of ' + other).thumbnail, 'data:');
  });

  test('editing a native bookmark only sends what was changed', async function(assert) {
    let session = fakeSession('solid');
    session.entries.push({ id: 'https://pod.example/b#it', nativeId: 'https://pod.example/b#it', record: {
      url, title: 'One', description: 'Old', tags: ['a, with a comma'], creator: 'https://pod.example/me'
    } });
    let { service, stored } = await this.start(session);
    let sent;
    let { update } = session.current;
    session.current.update = (id, changes) => { sent = changes; return update(id, changes); };
    await this.edit(service, 'https://pod.example/b#it', { url: url + '/moved', description: '' });

    assert.deepEqual(sent, { url: url + '/moved', description: undefined });
    assert.equal(session.entries[0].record.creator, 'https://pod.example/me');
    assert.equal(service.archiveBookmarks.length, 1);
    assert.equal(service.archiveBookmarks[0].url, url + '/moved');
    assert.equal(stored.size, 0);

    await service.removeBookmark('https://pod.example/b#it');
    assert.equal(service.archiveBookmarks.length, 0);
  });

  test('editing in the archive keeps the thumbnail, also when the address is typed again', async function(assert) {
    let { service, stored } = await this.start({ current: undefined }, [doc(url, { thumbnail: 'data:' })]);
    await this.edit(service, 'id of ' + url, { title: 'New', urlChanged: true });

    assert.equal(stored.get('id of ' + url).title, 'New');
    assert.equal(stored.get('id of ' + url).thumbnail, 'data:');
  });

  test('a native bookmark is also found by the id that other devices know', async function(assert) {
    let session = fakeSession('solid');
    session.entries.push({ id: 'new:1', nativeId: 'https://pod.example/b#it', record: { url, title: 'One' } });
    let { service } = await this.start(session);

    assert.equal((await service.getBookmark('https://pod.example/b#it')).id, 'new:1');
  });

  test('moving removes only what the storage holds completely', async function(assert) {
    let session = fakeSession('solid', { refuse: record => record.title === 'Refused' });
    let { service, stored } = await this.start(session, [
      doc(url, { tags: ['a'] }),
      doc(url + '/thumbnail', { thumbnail: 'data:' }),
      doc(url + '/refused', { title: 'Refused' })
    ]);
    assert.equal(service.movableCount, 2);
    assert.ok(service.canMove);
    await service.moveToNative();

    assert.deepEqual(session.entries.map(entry => entry.record), [
      { url, title: 'Title', tags: ['a'], createdAt: '2026-01-01T10:00:00.000Z' }
    ]);
    assert.deepEqual([...stored.keys()], ['id of ' + url + '/thumbnail', 'id of ' + url + '/refused']);
    assert.equal(service.stayedCount, 2);
    assert.equal(service.archiveBookmarks.length, 3);
    assert.notOk(service.moving);
  });

  test('moving keeps a bookmark that was edited in the meantime', async function(assert) {
    let session = fakeSession('solid');
    let { service, stored } = await this.start(session, [doc(url)]);
    let { adopt } = session.current;
    session.current.adopt = record => {
      stored.set('id of ' + url, doc(url, { title: 'Edited' }));
      return adopt(record);
    };
    await service.moveToNative();

    assert.equal(stored.get('id of ' + url).title, 'Edited');
    assert.equal(service.stayedCount, 1);
  });

  test('bookmarks with a date are not offered for moving to Atomic', async function(assert) {
    let { service } = await this.start(fakeSession('atomic'), [doc(url)]);

    assert.equal(service.movableCount, 0);
  });

  test('shows what the storage refused, and offers no move while it can not be reached', async function(assert) {
    let session = fakeSession('solid');
    session.entries.push({ id: 'new:1', record: { url, title: 'One' }, unsent: true, error: 'No' });
    let { service } = await this.start(session, [doc(url + '/archive')]);
    assert.equal(service.archiveBookmarks.findBy('isNative').saveError, 'No');
    assert.ok(service.canMove);
    service.set('nativeStatus', { connected: true, error: 'Failed to fetch' });
    assert.notOk(service.canMove);
  });

  test('native bookmarks leave the list with their account', async function(assert) {
    let session = fakeSession('solid');
    session.entries.push({ id: 'new:1', record: { url, title: 'One' } });
    let { service } = await this.start(session, [doc(url + '/archive')]);
    assert.equal(service.archiveBookmarks.length, 2);
    session.current = undefined;
    await service.refreshNativeBookmarks();

    assert.deepEqual(service.archiveBookmarks.mapBy('url'), [url + '/archive']);
    assert.equal(service.nativeBackend, null);
  });

  test('both versions of a native bookmark that changed on two devices are in the list', async function(assert) {
    let session = fakeSession('solid');
    session.entries.push({ id: 'new:1', nativeId: 'https://pod.example/b#it', record: { url, title: 'Mine' }, unsent: true });
    let { service } = await this.start(session);
    // This is what the library does with them
    session.entries[0].nativeId = 'https://pod.example/c#it';
    session.entries.push({ id: 'other:1', nativeId: 'https://pod.example/b#it', record: { url, title: 'Theirs' } });
    await service.refreshNativeBookmarks();

    assert.deepEqual(service.archiveBookmarks.mapBy('title'), ['Mine', 'Theirs']);
    assert.equal(service.conflicts.length, 0);
  });

  test('an open form of a native bookmark follows changes from elsewhere, and only sends what was typed', async function(assert) {
    let session = fakeSession('solid');
    session.entries.push({ id: 'b', nativeId: 'b', record: { url, title: 'One', tags: ['a, with a comma'] } });
    let { service } = await this.start(session);
    let route = this.owner.lookup('route:archive/edit');
    let controller = route.controller = this.owner.lookup('controller:archive/edit');
    route.setupController(controller, await service.getBookmark('b'));
    route.activate();
    controller.model.set('description', 'Typed');
    session.entries[0].record = { url, title: 'Theirs', tags: ['new'] };
    await service.refreshNativeBookmarks();
    assert.equal(controller.model.title, 'Theirs');
    assert.equal(controller.model.tags, 'new');
    assert.equal(controller.model.description, 'Typed');

    let sent;
    let { update } = session.current;
    session.current.update = (id, changes) => { sent = changes; return update(id, changes); };
    await service.storeBookmark(controller.model);
    assert.deepEqual(sent, { description: 'Typed' });

    let shown = [];
    route.transitionTo = name => shown.push(name);
    await service.removeBookmark('b');
    assert.deepEqual(shown, [], 'removing it here still shows the confirmation');
    route.deactivate();
  });

  test('a document that was changed here and moved on another device can still get this version', async function(assert) {
    let session = fakeSession('solid');
    let mine = doc(url, { title: 'Mine' });
    let { service, stored } = await this.start(session, [mine]);
    stored.clear();
    service.addConflict(mine.id, mine, null);
    service.showVersion(mine.id, null);
    assert.deepEqual(service.conflicts.mapBy('message'), ['bookmark.conflict.deleted']);

    session.entries.push({ id: 'b', nativeId: 'b', record: { url, title: 'Title', description: 'Old' } });
    await service.refreshNativeBookmarks();
    assert.deepEqual(service.conflicts.mapBy('message'), ['bookmark.conflict.changed']);

    await service.useMyVersion(service.conflicts[0]);
    assert.deepEqual(session.entries.map(entry => entry.record), [{ url, title: 'Mine' }]);
    assert.equal(stored.size, 0);
    assert.deepEqual(service.archiveBookmarks.mapBy('title'), ['Mine']);
    assert.equal(service.conflicts.length, 0);
  });
});
