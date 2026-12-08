import { scheduleOnce } from '@ember/runloop';

export default {
  setupConnection() {
    this.setProperties({
      atomic: true,
      connecting: false,
      connected: true,
      remoteStorage: { bookmarks: this.atomicBookmarks },
    });
    scheduleOnce('actions', this, () => {
      this.trigger('connectionStateReady');
    });
  },

  setupChangeHandler() {},

  createTagListCache() {},

  getTagListCache() {
    return [...new Set(this.archiveBookmarks.flatMap(bookmark => bookmark.tags || []))].sort();
  },
};
