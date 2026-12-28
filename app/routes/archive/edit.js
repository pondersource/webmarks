import { inject as service } from '@ember/service';
import Route from '@ember/routing/route';
import Bookmark from 'webmarks/models/bookmark';

/** The fields as the form shows them. The address is not here, because the id depends on it. */
function formFields({ title, description, tags }) {
  return {
    title: title || '',
    description: description || '',
    tags: tags instanceof Array ? tags.join(', ') : tags || ''
  };
}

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

  activate() {
    this._super(...arguments);
    this.storage.on('versionShown', this, 'updateForm');
  },

  deactivate() {
    this._super(...arguments);
    this.storage.off('versionShown', this, 'updateForm');
  },

  setupController(controller, model) {
    let tags = this.storage.getTagListCache();
    controller.set('availableTags', tags);
    // clone the bookmark for editing so it's only persisted when
    // submitting the form
    let bookmark = Bookmark.create(model.getProperties(
      'id', 'url', 'title', 'description', 'tags', 'createdAt', 'updatedAt', 'isNative', 'nativeId'
    ));
    bookmark.setProperties(formFields(model));
    bookmark.set('original', bookmark.serialize);
    controller.set('unchanged', formFields(model));
    this._super(controller, bookmark);
  },

  /**
   * Another version of the open bookmark is shown now. Without this, saving the
   * form would write the old one back. What was typed here stays in the form.
   */
  updateForm(id, version) {
    let { model, unchanged, showConfirmation } = this.controller;
    if (model.id !== id || showConfirmation) { return; }

    let fields = Object.keys(unchanged);
    let isChanged = name => (model.get(name) || '') !== unchanged[name];

    if (!version) {
      if (!model.urlChanged && !fields.some(isChanged)) { this.transitionTo('archive.index'); }
      return;
    }

    let latest = formFields(version);
    fields.reject(isChanged).forEach(name => model.set(name, latest[name]));
    model.setProperties({ createdAt: version.createdAt, updatedAt: version.updatedAt });
    // Keeps the address, because the form still shows the one it was opened with
    let { title, description, tags } = Bookmark.create(latest).serialize;
    model.set('original', Object.assign({}, model.original, { title, description, tags }));
    this.controller.set('unchanged', latest);
  },

  resetController (controller) {
    controller.set('showConfirmation', false);
    controller.set('saveFailed', false);
  }

});
