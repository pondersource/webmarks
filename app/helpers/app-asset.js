import { helper } from '@ember/component/helper';

export default helper(([name]) => window.webmarksHost?.assets[name] ?? '/' + name);
