// TEST COPY ONLY. Runs before everything else.
// The live program and this copy share one web address (origin), so this copy keeps its data under its own names:
// it cannot read or change the projects, inputs or AI keys of the live program.
(() => {
  const PRE = 'wtest150.', S = Storage.prototype, D = IDBFactory.prototype;
  const get = S.getItem, set = S.setItem, del = S.removeItem, open = D.open, drop = D.deleteDatabase;
  S.getItem = function (k) { return get.call(this, PRE + k); };
  S.setItem = function (k, v) { return set.call(this, PRE + k, v); };
  S.removeItem = function (k) { return del.call(this, PRE + k); };
  D.open = function (n, ...a) { return open.call(this, PRE + n, ...a); };
  D.deleteDatabase = function (n) { return drop.call(this, PRE + n); };
  addEventListener('DOMContentLoaded', () => {
    const b = document.createElement('div'); b.id = 'testbar'; b.setAttribute('role', 'note');
    b.textContent = 'TEST VERSION, not the live program. Projects here are kept apart from your real ones.';
    b.style.cssText = 'background:#b0147a;color:#fff;font:600 14px Inter,sans-serif;text-align:center;padding:6px 10px';
    document.body.prepend(b);
  });
})();
