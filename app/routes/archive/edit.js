import { inject as service } from '@ember/service';
import Route from '@ember/routing/route';
import Bookmark from 'webmarks/models/bookmark';

export default Route.extend({

  storage: service(),
  i18n: service(),

  model(params) {
    return this.storage.getBookmark(params.bookmark_id);
  },

  afterModel(model) {
    // It was deleted, or belongs to a storage that is no longer connected
    if (!model) { this.transitionTo('archive.index'); }
  },

  setupController(controller, model) {

    let tags = this.storage.getTagListCache();
    controller.set('availableTags', tags);
    // clone the bookmark for editing so it's only persisted when
    // submitting the form
    let bookmark = Bookmark.create(model.getProperties(
      'id', 'url', 'title', 'description', 'tags', 'createdAt', 'updatedAt', 'isNative', 'nativeId'
    ));
    if (bookmark.tags instanceof Array) {
      bookmark.set('tags', bookmark.tags.join(', '));
    }
    bookmark.set('original', bookmark.serialize);
    this._super(controller, bookmark);
  },

  resetController (controller) {
    controller.set('showConfirmation', false);
    controller.set('saveFailed', false);
  }

});
