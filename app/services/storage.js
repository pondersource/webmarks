import { Promise } from 'rsvp';
import Service from '@ember/service';
import Evented from '@ember/object/evented';
import { run } from '@ember/runloop';
import { isEmpty, isPresent } from '@ember/utils';
import config from 'webmarks/config/environment';
import Bookmark from 'webmarks/models/bookmark';
import RemoteStorage from 'remotestoragejs';
import { withChanges } from '@pondersource/rs-apps';
import storageApiKeys from '../config/storage-providers';
import { configureProviderRedirects } from '../utils/provider-redirects';
import Widget from 'remotestorage-widget';
import Bookmarks from 'remotestorage-module-bookmarks';
import sameBookmark from '../utils/same-bookmark';

export default Service.extend(Evented, {

  remoteStorage: null,
  widget: null,
  connecting: true,
  connected: false,
  archiveBookmarks: null,
  bookmarksLoaded: false,
  tags: null,
  // Changes made here that lost from a change on another device
  conflicts: null,

  init() {
    this._super(...arguments);

    this.set('archiveBookmarks', []);
    this.set('conflicts', []);

    if (config.environment !== 'test') {
      this.setupRemoteStorage();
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
        resolve(this.archiveBookmarks.findBy('id', id));
      } else {
        this.loadBookmarks().then((bookmarks) => {
          resolve(bookmarks.findBy('id', id));
        }).catch(reject);
      }
    });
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
          createdAt: bookmark.createdAt
        });

        let oldItem = archiveBookmarks.findBy('id', item.id);
        if (oldItem) {
          archiveBookmarks.removeObject(oldItem);
        }

        archiveBookmarks.pushObject(item);
      });
      this.set('bookmarksLoaded', true);
      // These may have come in after the storage was read
      this.conflicts.forEach(({ id, theirs }) => this.showVersion(id, theirs));
      this.createTagListCache();

      return archiveBookmarks;
    });
  },

  removeBookmark(id) {
    let bookmark = this.archiveBookmarks.findBy('id', id);

    return this.remoteStorage.bookmarks.archive.remove(id).then(() => {
      this.archiveBookmarks.removeObject(bookmark);
      this.dismissConflict(id);
    });
  },

  storeBookmark(item) {
    let oldId = null;
    if (item.urlChanged) { oldId = item.id; }

    return this.remoteStorage.bookmarks.archive.store(item.serialize)
      .then(bookmark => {
        // Remove existing item from collection if exists
        let oldItem = this.archiveBookmarks.findBy('id', bookmark.id) ||
                      this.archiveBookmarks.findBy('id', oldId);
        if (oldItem) { this.archiveBookmarks.removeObject(oldItem); }

        // Add new item to collection
        let newItem = Bookmark.create(bookmark);
        this.archiveBookmarks.pushObject(newItem);
        this.dismissConflict(bookmark.id);
      })
      .then(() => {
        // If the URL (and thus ID) was changed, delete the old document
        return oldId ? this.remoteStorage.bookmarks.archive.remove(oldId)
                     : Promise.resolve();
      })
  },

  setupRemoteStorage() {
    RemoteStorage.Atomic.loadSDK = window.loadPonderSourceAtomicSDK;
    const remoteStorage = new RemoteStorage({modules: [withChanges(Bookmarks, 'onArchiveChange', 'archive/')]});
    this.set('remoteStorage', remoteStorage);

    remoteStorage.access.claim('bookmarks', 'rw');
    remoteStorage.caching.enable('/bookmarks/archive/');

    remoteStorage.setApiKeys(storageApiKeys);

    configureProviderRedirects(remoteStorage, '/archive');

    // Before the bookmarks are loaded, because syncing starts earlier
    this.setupChangeHandler();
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
      if (!['remote', 'conflict'].includes(event.origin)) { return; }

      run(() => {
        // rs.js uses undefined or false for a document that is not there
        let mine = event.oldValue || null;
        let theirs = event.newValue || null;
        let { id } = theirs || mine;

        if (event.origin === 'conflict') {
          this.addConflict(id, mine, theirs);
        } else {
          let conflict = this.conflicts.findBy('id', id);
          if (conflict) { conflict.theirs = theirs; }
        }

        if (this.bookmarksLoaded) { this.showVersion(id, theirs); }
      });
    });
  },

  /**
   * Shows a version of a bookmark that was not made in the form here
   *
   * @param {string} id
   * @param {object|null} version - The document, or null when it was deleted
   * @protected
   */
  showVersion(id, version) {
    let oldItem = this.archiveBookmarks.findBy('id', id);
    if (oldItem) { this.archiveBookmarks.removeObject(oldItem); }
    if (version) { this.archiveBookmarks.pushObject(Bookmark.create(version)); }

    this.trigger('versionShown', id, version);
  },

  /**
   * Remembers that another device changed the same bookmark first. The storage
   * keeps that version, so this one is only left here.
   *
   * @protected
   */
  addConflict(id, mine, theirs) {
    this.dismissConflict(id);
    if (sameBookmark(mine, theirs)) { return; }

    this.conflicts.pushObject({
      id, mine, theirs,
      title: (mine || theirs).title,
      message: !mine ? 'bookmark.conflict.notRemoved'
                     : theirs ? 'bookmark.conflict.changed' : 'bookmark.conflict.deleted'
    });
  },

  dismissConflict(id) {
    this.conflicts.removeObjects(this.conflicts.filterBy('id', id));
  },

  /** Saves the version that lost again, over the one from the other device. */
  useMyVersion(conflict) {
    return this.remoteStorage.bookmarks.archive.store(Object.assign({}, conflict.mine))
      .then(bookmark => {
        this.dismissConflict(conflict.id);
        this.showVersion(bookmark.id, bookmark);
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

      this.set('archiveBookmarks', []);
      this.set('conflicts', []);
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

