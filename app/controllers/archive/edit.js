import ArchiveNewController from 'webmarks/controllers/archive/new';
import { inject as service } from '@ember/service';

var ArchiveEditController = ArchiveNewController.extend({

  i18n: service(),
  showConfirmation: false,

  actions: {

    async remove(item) {
      try {
        const message = this.i18n.t('bookmark.edit.form.confirmDeletion');
        const confirmed = this.storage.atomic
          ? await this.storage.atomicBookmarks.confirmDelete(message)
          : confirm(message);
        if (!confirmed) return;

        await this.storage.removeBookmark(item.id);
        this.set('showConfirmation', true);
      } catch (error) {
        console.log('ERROR:');
        console.log(error);
      }
    }

  }

});

export default ArchiveEditController;
