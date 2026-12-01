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
  saving: false,

  bookmarkletUsed: false,

  bookmarkletLink: computed(function() {
    return htmlSafe(`javascript:void(location.href="${window.location.origin}/archive/new/?url="+encodeURIComponent(location.href)+"&title="+encodeURIComponent(document.title))`);
  }),

  actions: {

    async commit() {
      if (this.saving) return;
      this.set('saving', true);

      try {
        await this.storage.storeBookmark(this.model);
        this.set('showConfirmation', true);
      } catch (error) {
        console.log('ERROR:');
        console.log(error);
      } finally {
        this.set('saving', false);
      }
    },

    cancel () {
      this.transitionToRoute('index');
    }

  }

});
