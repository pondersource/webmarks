import { inject as service } from '@ember/service';
import Route from '@ember/routing/route';
import Bookmark from 'webmarks/models/bookmark';

export default Route.extend({

  storage: service(),
  i18n: service(),

  model(params) {
    return this.storage.getBookmark(params.bookmark_id);
  },

  setupController(controller, model) {
    const tags = this.storage.getTagListCache();
    controller.set('availableTags', tags);
    const draft = Bookmark.create(model);
    if (Array.isArray(draft.tags)) draft.set('tags', draft.tags.join(', '));
    this._super(controller, draft);
  },

  resetController (controller) {
    controller.set('showConfirmation', false);
  }

});
