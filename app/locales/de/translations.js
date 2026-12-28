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
      saveFailed: 'Dieses Lesezeichen konnte nicht gespeichert werden. Prüfe die Verbindung zu deinem Speicher und versuche es noch einmal.',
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
    native: {
      movable: {
        one: '1 Lesezeichen ist in einem Format gespeichert, das nur Webmarks liest. Andere Apps auf deinem Speicher können es nutzen, sobald du es verschiebst.',
        other: '{{count}} Lesezeichen sind in einem Format gespeichert, das nur Webmarks liest. Andere Apps auf deinem Speicher können sie nutzen, sobald du sie verschiebst.'
      },
      move: 'Verschieben',
      moving: 'Deine Lesezeichen werden verschoben. Lass diese Seite offen.',
      stayed: {
        one: '1 Lesezeichen blieb, wie es war, weil dieser Speicher es nicht vollständig speichern konnte.',
        other: '{{count}} Lesezeichen blieben, wie sie waren, weil dieser Speicher sie nicht vollständig speichern konnte.'
      },
      unsent: 'Noch nicht an deinen Speicher gesendet',
      saveError: 'Dein Speicher hat diese Änderung abgelehnt',
      notSynced: 'Deine Lesezeichen sind nicht erreichbar:'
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
