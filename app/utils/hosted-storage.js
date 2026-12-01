import RemoteStorage from 'remotestoragejs';

// Keep rs.js data modules and await writes from the embedder before saving.
export function connectHostedStorage(transport, modules) {
  const storage = new RemoteStorage({
    cache: false,
    disableFeatures: ['Authorize', 'Discover', 'Dropbox', 'GoogleDrive'],
    modules,
  });
  const request = async (method, path, body, contentType) => {
    const result = await transport.request({ method, path, body, contentType });
    if (![200, 201, 404].includes(result.statusCode) || (result.statusCode === 404 && method === 'PUT')) {
      throw new Error('Nextcloud could not ' + method.toLowerCase() + ' this bookmark.');
    }
    return result;
  };
  Object.assign(storage.remote, {
    connected: true,
    userAddress: 'Nextcloud',
    get: path => request('GET', path),
    put: (path, body, contentType) => request('PUT', path, body, contentType),
    delete: path => request('DELETE', path),
    getItemURL: async () => undefined,
  });
  return storage;
}
