import { htmlSafe } from '@ember/template';
import { computed } from '@ember/object';
import { inject as service } from '@ember/service';
import Controller from '@ember/controller';

export default Controller.extend({

  storage: service(),

  queryParams: ['title', 'url', 'description'],
  title: null,
  url: null,
  description: null,
  showConfirmation: false,
  formError: '',

  bookmarkletUsed: false,

  showBookmarklet: computed('bookmarkletUsed', function() {
    return !this.bookmarkletUsed && !this.storage.host;
  }),

  bookmarkletLink: computed(function() {
    return htmlSafe(`javascript:void(location.href="${window.location.origin}/archive/new/?url="+encodeURIComponent(location.href)+"&title="+encodeURIComponent(document.title))`);
  }),

  actions: {

    commit () {
      this.set('formError', '');
      this.storage.storeBookmark(this.model)
        .then(() => {
          this.set('showConfirmation', true);
        })
        .catch(error => {
          this.set('formError', error.message);
        });
    },

    cancel () {
      this.transitionToRoute('index');
    }

  }

});
