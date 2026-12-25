// holds a copied page inside the app; the rules in live.html keep it on the project's own files
(() => {
  const src = decodeURIComponent(location.search.slice(1));
  if (!/^https:\/\/project\.webby\.example\/(~\d+\/)?live\/[\w.-]+\/[\w-]+\.html\?\w+$/.test(src)) return;
  const f = document.createElement('iframe');
  f.setAttribute('sandbox', 'allow-scripts allow-pointer-lock'); f.allow = 'autoplay; fullscreen'; f.referrerPolicy = 'no-referrer'; f.name = window.name; f.src = src;
  addEventListener('message', (e) => {
    if (e.source === f.contentWindow && e.data?.webbyLive) parent.postMessage(e.data, '*');
    else if (e.source === parent && typeof e.data?.pick === 'boolean') f.contentWindow.postMessage({ pick: e.data.pick }, '*');
  });
  document.body.append(f);
})();
