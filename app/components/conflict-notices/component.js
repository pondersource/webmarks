import { inject as service } from '@ember/service';
import Component from '@ember/component';

export default Component.extend({

  storage: service(),

  tagName: '',

  actions: {

    useMyVersion(conflict) {
      this.storage.useMyVersion(conflict).catch(error => {
        console.log('ERROR:');
        console.log(error);
      });
    },

    close(conflict) {
      this.storage.dismissConflict(conflict.id);
    }

  }

});
