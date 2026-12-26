// holds a plugin inside the app; the rules in plugin.html keep it on its own files. Messages pass through here, both ways
(() => {
  const id = location.search.slice(1); if (!/^[a-z0-9-]{2,41}$/.test(id)) return;
  const f = document.createElement('iframe');
  f.setAttribute('sandbox', 'allow-scripts allow-forms'); f.allow = ''; f.referrerPolicy = 'no-referrer'; f.src = `https://plugin.webby-addon.example/${id}/`;
  addEventListener('message', (e) => {
    if (e.source === f.contentWindow) parent.postMessage({ webbyPlugin: id, say: e.data }, location.origin);
    else if (e.source === parent) f.contentWindow.postMessage(e.data, '*');
  });
  document.body.append(f);
})();
