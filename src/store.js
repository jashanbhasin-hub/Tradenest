'use strict';
const fs = require('fs'), path = require('path');
// Tiny JSON settings file with atomic, debounced writes.
class Store {
  constructor(file) { this.file = file; this.d = {}; this.timer = null; try { this.d = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { this.d = {}; } }
  get(k, def) { return this.d[k] === undefined ? def : JSON.parse(JSON.stringify(this.d[k])); }
  set(k, v) { this.d[k] = v; clearTimeout(this.timer); this.timer = setTimeout(() => this.flush(), 300); }
  flush() {
    clearTimeout(this.timer);
    try { fs.mkdirSync(path.dirname(this.file), { recursive: true }); fs.writeFileSync(this.file + '.tmp', JSON.stringify(this.d)); fs.renameSync(this.file + '.tmp', this.file); } catch (e) { console.error('settings save failed', e.message); }
  }
}
module.exports = { Store };
