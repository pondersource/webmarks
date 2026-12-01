import ArchiveNewController from 'webmarks/controllers/archive/new';
import { inject as service } from '@ember/service';

var ArchiveEditController = ArchiveNewController.extend({

  i18n: service(),
  showConfirmation: false,

  actions: {

    async remove(item) {
      const message = String(this.i18n.t('bookmark.edit.form.confirmDeletion'));
      const confirmed = this.storage.host ? await this.storage.host.confirmDelete(message) : confirm(message);
      if (!confirmed) return;
      this.set('formError', '');
      try {
        await this.storage.removeBookmark(item.id);
        this.set('showConfirmation', true);
      } catch (error) {
        this.set('formError', error.message);
      }
    }

  }

});

export default ArchiveEditController;
