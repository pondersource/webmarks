import { Promise } from 'rsvp';
import Service from '@ember/service';
import Evented from '@ember/object/evented';
import { run } from '@ember/runloop';
import { computed } from '@ember/object';
import { isEmpty, isPresent } from '@ember/utils';
import config from 'webmarks/config/environment';
import Bookmark from 'webmarks/models/bookmark';
import RemoteStorage from 'remotestoragejs';
import { withChanges } from '@pondersource/rs-apps';
import storageApiKeys from '../config/storage-providers';
import { configureProviderRedirects } from '../utils/provider-redirects';
import Widget from 'remotestorage-widget';
import Bookmarks from 'remotestorage-module-bookmarks';
import { bookmarksSession } from '@pondersource/bookmarks-native/session';
import { changedFields, hasMore, isMovable, isWebAddress, toProperties, toRecord } from '../utils/native-bookmarks';

export default Service.extend(Evented, {

  remoteStorage: null,
  widget: null,
  connecting: true,
  connected: false,
  archiveBookmarks: null,
  bookmarksLoaded: false,
  tags: null,

  // Bookmarks in the own format of Solid, LWS, NextGraph or Atomic. Other
  // storages have none, and `session.current` is then undefined.
  session: null,
  nativeBackend: null,
  nativeStatus: null,
  moving: false,
  stayedCount: 0,

  /** How many bookmarks can be moved to the own format of the connected storage. */
  movableCount: computed('nativeBackend', 'archiveBookmarks.@each.{isNative,hasMore,url,createdAt}', function() {
    if (!this.nativeBackend) { return 0; }
    return this.archiveBookmarks.filter(item => !item.isNative && isMovable(item, this.nativeBackend)).length;
  }),

  canMove: computed('movableCount', 'nativeStatus.{connected,error}', function() {
    let { connected, error } = this.nativeStatus || {};
    return this.movableCount > 0 && Boolean(connected) && !error;
  }),

  init() {
    this._super(...arguments);

    this.set('archiveBookmarks', []);

    if (config.environment !== 'test') {
      this.setupRemoteStorage();
      this.setupNativeSession();
      this.setupConnectWidget();
      this.setupEventHandlers();
    }
  },

  getBookmarks() {
    return new Promise((resolve, reject) => {
      if (this.bookmarksLoaded) {
        resolve(this.archiveBookmarks);
      } else {
        this.loadBookmarks().then((bookmarks) => {
          resolve(bookmarks);
        }).catch(reject);
      }
    });
  },

  getBookmark(id) {
    return new Promise((resolve, reject) => {
      if (this.bookmarksLoaded) {
        resolve(this.findBookmark(id));
      } else {
        this.loadBookmarks().then(() => {
          resolve(this.findBookmark(id));
        }).catch(reject);
      }
    });
  },

  findBookmark(id) {
    // On another device, or after connecting again, only nativeId is the same.
    return this.archiveBookmarks.findBy('id', id) ||
           this.archiveBookmarks.findBy('nativeId', id);
  },

  /**
   * Fetches bookmarks from storage
   *
   * @protected
   */
  fetchBookmarks() {
    let archive = this.remoteStorage.bookmarks.archive;

    return new Promise((resolve/*, reject */) => {
      archive.getAll(false).then(resolve);
      // TODO add sync error handling
    });
  },

  /**
   * Load all bookmarks into archiveBookmarks collection as model instances
   *
   * @protected
   */
  loadBookmarks() {
    if (!this.loading) {
      this.loading = this.loadAll().finally(() => { this.loading = null; });
    }
    return this.loading;
  },

  loadAll() {
    return this.fetchBookmarks().then((bookmarks) => {
      let archiveBookmarks = this.archiveBookmarks;

      bookmarks.forEach((bookmark) => {
        if (isEmpty(bookmark.title) || isEmpty(bookmark.url)) {
          console.warn('Encountered an invalid bookmark object', bookmark);
          return;
        }

        let item = Bookmark.create({
          id: bookmark.id,
          url: bookmark.url,
          title: bookmark.title,
          description: bookmark.description,
          tags: bookmark.tags,
          createdAt: bookmark.createdAt,
          hasMore: hasMore(bookmark)
        });

        let oldItem = archiveBookmarks.findBy('id', item.id);
        if (oldItem) {
          archiveBookmarks.removeObject(oldItem);
        }

        archiveBookmarks.pushObject(item);
      });
      this.set('bookmarksLoaded', true);
      this.createTagListCache();
      this.setupChangeHandler();

      return this.refreshNativeBookmarks();
    }).then(() => this.archiveBookmarks);
  },

  /**
   * Shows the native bookmarks as they are on this device now
   *
   * @protected
   */
  refreshNativeBookmarks() {
    if (this.refreshing) {
      this.refreshAgain = true;
      return this.refreshing;
    }

    this.refreshing = this.listNativeBookmarks();
    return this.refreshing;
  },

  async listNativeBookmarks() {
    try {
      do {
        this.refreshAgain = false;
        let records = this.session && this.session.current;
        let entries = await (records ? records.list() : []);
        // Another account may have been connected in the meantime
        if (records !== (this.session && this.session.current)) {
          this.refreshAgain = true;
        } else {
          run(() => this.showNativeBookmarks(entries));
        }
      } while (this.refreshAgain);
    } finally {
      this.refreshing = null;
    }
  },

  showNativeBookmarks(entries) {
    if (this.isDestroyed || this.isDestroying) { return; }

    let archiveBookmarks = this.archiveBookmarks;
    let shown = new Map(archiveBookmarks.filterBy('isNative').map(item => [item.id, item]));

    // Without a connection nothing can be sent, which says nothing about one bookmark
    let unreachable = Boolean(this.nativeStatus && this.nativeStatus.error);

    this.set('nativeBackend', this.session && this.session.current ? this.session.backend : null);
    entries.forEach(entry => {
      if (unreachable) { entry.error = undefined; }
      let item = shown.get(entry.id);
      if (item) {
        item.setProperties(toProperties(entry));
        shown.delete(entry.id);
      } else {
        archiveBookmarks.pushObject(Bookmark.create(toProperties(entry)));
      }
    });
    archiveBookmarks.removeObjects([...shown.values()]);
    if (this.bookmarksLoaded) { this.createTagListCache(); }
  },

  removeBookmark(id) {
    let bookmark = this.findBookmark(id);

    if (bookmark && bookmark.isNative) {
      return this.nativeRecords().then(records => records.delete(bookmark.id))
                                 .then(() => this.refreshNativeBookmarks());
    }

    return this.remoteStorage.bookmarks.archive.remove(id).then(() => {
      this.archiveBookmarks.removeObject(bookmark);
    });
  },

  /** Rejects if the storage was disconnected or changed while a form was open. */
  async nativeRecords() {
    let records = this.session && this.session.current;
    if (!records) { throw new Error('The storage of this bookmark is not connected'); }
    return records;
  },

  async storeBookmark(item) {
    if (item.isNative) {
      let records = await this.nativeRecords();
      await records.update(item.id, changedFields(item.original, item.serialize));
      return this.refreshNativeBookmarks();
    }

    if (item.isNew && this.session && this.session.current && isWebAddress(item.url)) {
      return this.storeNewBookmark(item);
    }

    return this.storeDocument(item);
  },

  /** Like in the archive, saving a web address again changes the bookmark that is already there. */
  async storeNewBookmark(item) {
    // The bookmarklet opens the form before the list was loaded
    await this.getBookmarks();

    let same = this.archiveBookmarks.filterBy('url', item.url);
    let existing = same.findBy('isNative');
    if (!existing && same.length > 0) { return this.storeDocument(item); }

    let records = await this.nativeRecords();
    let record = toRecord(item.serialize, this.session.backend);
    if (existing) {
      await records.update(existing.id, record);
    } else {
      if (this.session.backend !== 'atomic') { record.createdAt = new Date().toISOString(); }
      await records.create(record);
    }

    return this.refreshNativeBookmarks();
  },

  /** What is in the archive now, on this device. */
  getDocument(id) {
    return this.remoteStorage.bookmarks.client.getObject(`archive/${id}`, false);
  },

  async storeDocument(item) {
    let archive = this.remoteStorage.bookmarks.archive;
    let oldId = null;
    if (item.urlChanged) { oldId = item.id; }

    // Keep what the form does not show, such as a thumbnail
    let stored = await this.getDocument(item.id || archive.idForUrl(item.url));
    let kept = Object.assign({}, stored);
    ['url', 'title', 'description', 'tags', 'createdAt', 'updatedAt'].forEach(name => delete kept[name]);

    return archive.store(Object.assign(kept, item.serialize))
      .then(bookmark => {
        // Remove existing item from collection if exists
        let oldItem = this.archiveBookmarks.findBy('id', bookmark.id) ||
                      this.archiveBookmarks.findBy('id', oldId);
        if (oldItem) { this.archiveBookmarks.removeObject(oldItem); }

        // Add new item to collection
        let newItem = this.createItem(bookmark);
        this.archiveBookmarks.pushObject(newItem);
      })
      .then(() => {
        // If the URL (and thus ID) was changed, delete the old document
        return oldId && oldId !== archive.idForUrl(item.url)
                     ? this.remoteStorage.bookmarks.archive.remove(oldId)
                     : Promise.resolve();
      })
      .then(() => this.createTagListCache());
  },

  createItem(doc) {
    return Bookmark.create(Object.assign({}, doc, { hasMore: hasMore(doc) }));
  },

  /**
   * Makes native bookmarks of the documents in the archive. A document is only
   * removed after its native bookmark was read back complete from the storage.
   */
  async moveToNative() {
    if (this.moving) { return; }

    this.setProperties({ moving: true, stayedCount: 0 });
    try {
      let session = this.session;
      let records = await this.nativeRecords();
      let archive = this.remoteStorage.bookmarks.archive;
      let stayed = 0;

      // Another device may already have made some of them
      await session.sync();

      for (let doc of await this.fetchBookmarks()) {
        if (records !== session.current) { return; }
        if (await this.moveDocument(doc, records, session.backend)) {
          await archive.remove(doc.id);
          let item = this.archiveBookmarks.findBy('id', doc.id);
          run(() => this.archiveBookmarks.removeObject(item));
        } else {
          stayed++;
        }
      }

      this.set('stayedCount', stayed);
    } finally {
      await this.refreshNativeBookmarks();
      this.set('moving', false);
    }
  },

  /** Whether the document is now a native bookmark, and can be removed. */
  async moveDocument(doc, records, backend) {
    if (!isMovable({ url: doc.url, createdAt: doc.createdAt, hasMore: hasMore(doc) }, backend)) { return false; }

    try {
      await records.adopt(toRecord(doc, backend));
    } catch (error) {
      console.warn('[storage] A bookmark stayed in the archive', error);
      return false;
    }

    // It may have been edited in the meantime. Then both stay.
    let now = await this.getDocument(doc.id);
    return JSON.stringify(now) === JSON.stringify(doc);
  },

  setupRemoteStorage() {
    RemoteStorage.Atomic.loadSDK = window.loadPonderSourceAtomicSDK;
    const remoteStorage = new RemoteStorage({modules: [withChanges(Bookmarks, 'onArchiveChange', 'archive/')]});
    this.set('remoteStorage', remoteStorage);

    remoteStorage.access.claim('bookmarks', 'rw');
    remoteStorage.caching.enable('/bookmarks/archive/');

    remoteStorage.setApiKeys(storageApiKeys);

    configureProviderRedirects(remoteStorage, '/archive');
  },

  setupNativeSession() {
    this.set('session', bookmarksSession(this.remoteStorage, {
      onChange: () => { this.refreshNativeBookmarks(); },
      onStatus: status => {
        run(() => this.set('nativeStatus', status));
        this.refreshNativeBookmarks();
      }
    }));
  },

  setupConnectWidget() {
    const widget = new Widget(this.remoteStorage, {
      solidProviders: { allowAnyProvider: true },
      domID: 'remotestorage-connect',
      redirectUri: window.location.href,
      modalBackdrop: true
    });

    // Attach widget to DOM
    widget.attach();

    this.set('widget', widget);
  },

  setupChangeHandler() {
    this.remoteStorage.bookmarks.onArchiveChange((event) => {
      run(() => {
        let archiveBookmarks = this.archiveBookmarks;

        if (!event.origin.match(/remote/)) { return; }
        let item;

        // New object coming in from remote
        if (!event.oldValue && event.newValue) {
          item = this.createItem(event.newValue);
          let oldItem = archiveBookmarks.findBy('id', item.id);
          if (oldItem) {
            console.warn('Received change event for a new item that was already cached', oldItem, event);
            archiveBookmarks.removeObject(oldItem);
          }
          archiveBookmarks.pushObject(item);
        }

        // Object deleted on remote
        if (event.oldValue && !event.newValue) {
          item = archiveBookmarks.findBy('id', event.oldValue.id);
          archiveBookmarks.removeObject(item);
        }

        // Object updated on remote
        if (event.oldValue && event.newValue) {
          item = this.createItem(event.newValue);
          let oldItem = archiveBookmarks.findBy('id', item.id);
          if (oldItem) { archiveBookmarks.removeObject(oldItem); }
          archiveBookmarks.pushObject(item);
        }
      });
    });
  },

  setupEventHandlers() {
    let rs = this.remoteStorage;

    rs.on('ready', () => {
      console.debug('rs.on ready');
      // this.set('connecting', false);
    });

    rs.on('connected', () => {
      console.debug('rs.on connected');
      this.set('connecting', false);
      this.set('connected', true);
      this.trigger('connected');
      this.trigger('connectionStateReady');
    });

    rs.on('not-connected', () => {
      console.debug('rs.on not-connected');
      this.set('connecting', false);
      this.set('connected', false);
      this.trigger('not-connected');
      this.trigger('connectionStateReady');
    });

    rs.on('disconnected', () => {
      console.debug('rs.on disconnected');
      this.set('connecting', false);
      this.set('connected', false);

      this.trigger('disconnected');

      // The pages show this same list, so empty it instead of replacing it
      this.archiveBookmarks.clear();
      this.set('stayedCount', 0);
      this.deleteTagListCache();
    });

    rs.on('connecting', () => {
      console.debug('rs.on connecting');
      this.set('connecting', true);
      this.set('connected', false);
    });

    rs.on('authing', () => {
      console.debug('rs.on authing');
      this.set('connecting', true);
      this.set('connected', false);
    });
  },

  createTagListCache() {
    let tagList = this.archiveBookmarks.mapBy('tags')
                           .compact()
                           .reduce((a, b) => a.concat(b), [''])
                           .reject((a) => isEmpty(a))
                           .uniq()
                           .sort();

    console.debug('[storage] Writing tag list to localStorage', JSON.stringify(tagList));

    try {
      localStorage.setItem('webmarks:tags', tagList);
    }
    catch(e) {
      console.warn('[storage] Error writing tag list to localStorage', e);
    }
  },

  getTagListCache() {
    let tagList = localStorage.getItem('webmarks:tags');

    if (isPresent(tagList)) {
      return tagList.split(',');
    } else {
      console.warn('[storage] Tag list from cache was empty');
      return [];
    }
  },

  deleteTagListCache() {
    try {
      return localStorage.removeItem('webmarks:tags');
    }
    catch(e) {
      console.warn('[storage] Error deleting tag list from localStorage', e);
      return false;
    }
  }

  // TODO
  // addToTagListCache() {
  //
  // }

});

