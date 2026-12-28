// Do not forget to import moment locale at ember-cli-build.js

export default {
  bookmark: {
    new: {
      header: 'Add a new bookmark',
      bookmarklet: {
        use_text: 'Use the bookmarklet',
        drag_text: 'Drag this to your bookmarks toolbar:',
        create_webmark: 'Create Webmark'
      }
    },
    index: {
      updated: 'updated',
      you_have_not_stored_any_bookmarks_yet: 'You haven&#39;t saved any bookmarks yet.',
      add_the_first_one: 'Add the first one',
      learn_more: 'Learn more about this app'
    },
    edit: {
      header: 'Update bookmark',
      form: {
        title: 'Title',
        url: 'URL',
        description: 'Description',
        tags: 'Tags',
        save: 'Save',
        cancel: 'Cancel',
        delete: 'Remove',
        confirmDeletion: 'Delete forever?'
      }
    },
    saved: {
      backToList: 'Back to list'
    },
    conflict: {
      changed: '"{{title}}" was also changed on another device. That version is shown now.',
      deleted: '"{{title}}" was deleted on another device.',
      notRemoved: '"{{title}}" was changed on another device, so it was not removed.',
      useMine: 'Use my version',
      close: 'Close'
    }
  },
  links: {
    add_new: 'Add new',
    edit: 'Edit',
    delete: 'Delete'
  },
  inputs: {
    text_fields: {
      'search.placeholder': 'Search'
    }
  },
  app_info: {
    nav: {
      about: 'App Info',
      privacy: 'Privacy Policy'
    }
  }
};
