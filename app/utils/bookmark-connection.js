import RemoteStorage from 'remotestoragejs';
import { withChanges } from '@pondersource/rs-apps';
import storageApiKeys from '../config/storage-providers';
import { configureProviderRedirects } from './provider-redirects';
import Widget from 'remotestorage-widget';
import Bookmarks from 'remotestorage-module-bookmarks';

export default {
  setupConnection() {
    this.setupRemoteStorage();
    this.setupConnectWidget();
    this.setupEventHandlers();
  },

  setupRemoteStorage() {
    RemoteStorage.Atomic.loadSDK = window.loadPonderSourceAtomicSDK;
    const remoteStorage = new RemoteStorage({modules: [withChanges(Bookmarks, 'onArchiveChange', 'archive/')]});
    this.set('remoteStorage', remoteStorage);

    remoteStorage.access.claim('bookmarks', 'rw');
    remoteStorage.caching.enable('/bookmarks/archive/');

    remoteStorage.setApiKeys(storageApiKeys);

    configureProviderRedirects(remoteStorage, '/archive');
  },

  setupConnectWidget() {
    const widget = new Widget(this.remoteStorage, {
      solidProviders: { allowAnyProvider: true },
      domID: 'remotestorage-connect',
      redirectUri: window.location.href,
      modalBackdrop: true
    });

    // Attach widget to DOM
    widget.attach();

    this.set('widget', widget);
  }
};
