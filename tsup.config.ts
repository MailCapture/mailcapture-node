import { defineConfig } from 'tsup'

export default defineConfig({
  entry: ['src/index.ts'],
  format: ['cjs', 'esm'],
  dts: true,
  clean: true,
  sourcemap: true,
  // Make `const MailCapture = require('mailcapture')` work in CJS.
  // tsup wraps everything in a namespace object by default; this footer
  // promotes the default export to module.exports while keeping all named
  // exports as properties on it (e.g. require('mailcapture').Inbox still works).
  footer: {
    js: `if (typeof module !== 'undefined' && module.exports && module.exports.default) {
  module.exports = Object.assign(module.exports.default, module.exports);
}`,
  },
})
