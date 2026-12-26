'use strict';
const { contextBridge, ipcRenderer } = require('electron');
const call = (name) => (...a) => ipcRenderer.invoke('api:' + name, ...a);
const names = ['state', 'tick', 'search', 'addSymbol', 'removeSymbol', 'setView', 'resetLists', 'setScope', 'setScanner', 'setCompare', 'saveList', 'swing', 'setFund', 'chart', 'insight', 'ruleStats', 'addRule', 'toggleRule', 'deleteRule', 'clearLog', 'setProvider', 'saveKite', 'kiteLogin', 'saveGroww', 'growwLogin', 'setNotify', 'saveTelegram', 'detectTelegram', 'testTelegram', 'testNotify'];
const api = Object.fromEntries(names.map((n) => [n, call(n)]));
for (const [k, ch] of [['onAlert', 'evt:alert'], ['onStatus', 'evt:status'], ['onRules', 'evt:rules'], ['onSelect', 'evt:select']]) api[k] = (cb) => ipcRenderer.on(ch, (_e, ...a) => cb(...a));
contextBridge.exposeInMainWorld('api', api);
