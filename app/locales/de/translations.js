// Do not forget to import moment locale at ember-cli-build.js

export default {
  bookmark: {
    new: {
      header: 'Bookmark hinzufügen',
      bookmarklet: {
        use_text: 'Verwende das Lesezeichen',
        drag_text: 'Ziehe den folgenden Link in deine Lesezeichen-Symbolleiste:',
        create_webmark: 'Webmark erstellen'
      }
    },
    index: {
      updated: 'aktualisiert',
      you_have_not_stored_any_bookmarks_yet: 'Du hast noch keine Web-Lesezeichen gespeichert.',
      add_the_first_one: 'Füge das erste hinzu',
      learn_more: 'Erfahre mehr über diese App'
    },
    edit: {
      header: 'Bookmark aktualisieren',
      form: {
        title: 'Titel',
        url: 'URL',
        description: 'Beschreibung',
        tags: 'Tags',
        save: 'Speichern',
        cancel: 'Abbrechen',
        delete: 'Löschen',
        confirmDeletion: 'Für immer löschen?'
      }
    },
    saved: {
      backToList: 'Zurück zur Übersicht'
    },
    conflict: {
      changed: '„{{title}}“ wurde auch auf einem anderen Gerät geändert. Jetzt wird diese Version angezeigt.',
      deleted: '„{{title}}“ wurde auf einem anderen Gerät gelöscht.',
      notRemoved: '„{{title}}“ wurde auf einem anderen Gerät geändert und deshalb nicht gelöscht.',
      useMine: 'Meine Version verwenden',
      close: 'Schließen'
    }
  },
  links: {
    add_new: 'Neu hinzufügen',
    edit: 'Editieren',
    delete: 'Löschen'
  },
  inputs: {
    text_fields: {
      'search.placeholder': 'Suche'
    }
  },
  app_info: {
    nav: {
      about: 'App-Info',
      privacy: 'Datenschutz'
    }
  }
};
