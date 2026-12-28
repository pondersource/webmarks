// Do not forget to import moment locale at ember-cli-build.js

export default {
  bookmark: {
    new: {
      header: 'Ajouter un nouveau favori',
      bookmarklet: {
        use_text: 'Utiliser le bookmarklet',
        drag_text: 'Glisser ce lien vers votre barre de favoris:',
        create_webmark: 'Créer le Webmark'
      }
    },
    index: {
      updated: 'modifié',
      you_have_not_stored_any_bookmarks_yet: 'Tu n\'as pas encore enregistré de favoris',
      add_the_first_one: 'Ajouter le premier',
      learn_more: 'En savoir plus sur cette application'
    },
    edit: {
      header: 'Modifier le favori',
      saveFailed: 'Impossible d’enregistrer ce favori. Vérifie la connexion à ton stockage et réessaie.',
      form: {
        title: 'Titre',
        url: 'URL',
        description: 'Description',
        tags: 'Tags',
        save: 'Enregistrer',
        cancel: 'Annuler',
        delete: 'Supprimer',
        confirmDeletion: 'Supprimer pour toujours ?'
      }
    },
    native: {
      movable: {
        one: '1 favori est enregistré dans un format que seul Webmarks lit. Les autres applications de ton stockage pourront l’utiliser une fois déplacé.',
        other: '{{count}} favoris sont enregistrés dans un format que seul Webmarks lit. Les autres applications de ton stockage pourront les utiliser une fois déplacés.'
      },
      move: 'Déplacer',
      moving: 'Déplacement de tes favoris. Garde cette page ouverte.',
      stayed: {
        one: '1 favori est resté tel quel, car ce stockage n’a pas pu l’enregistrer en entier.',
        other: '{{count}} favoris sont restés tels quels, car ce stockage n’a pas pu les enregistrer en entier.'
      },
      unsent: 'Pas encore envoyé à ton stockage',
      saveError: 'Ton stockage a refusé cette modification',
      notSynced: 'Tes favoris sont inaccessibles :'
    },
    saved: {
      backToList: 'Retour à la liste'
    },
    conflict: {
      changed: '« {{title}} » a aussi été modifié sur un autre appareil. Cette version est affichée maintenant.',
      deleted: '« {{title}} » a été supprimé sur un autre appareil.',
      notRemoved: '« {{title}} » a été modifié sur un autre appareil et n’a donc pas été supprimé.',
      useMine: 'Utiliser ma version',
      close: 'Fermer'
    }
  },
  links: {
    add_new: 'Ajouter',
    edit: 'Modifier',
    delete: 'Supprimer'
  },
  inputs: {
    text_fields: {
      'search.placeholder': 'Chercher'
    }
  },
  app_info: {
    nav: {
      about: 'App Info',
      privacy:  'Vos données'
    }
  }
};
