'use strict';
// Runs async tasks one at a time with a minimum gap (keeps us under broker / Yahoo rate limits).
function makeQueue(gapMs) {
  let tail = Promise.resolve();
  return (task) => {
    const run = tail.then(() => task());
    tail = run.catch(() => {}).then(() => new Promise((r) => setTimeout(r, gapMs)));
    return run;
  };
}
module.exports = { makeQueue };
