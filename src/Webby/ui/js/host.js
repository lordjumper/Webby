const wv = window.chrome?.webview;
let next = 1;
const waiting = new Map();
const hears = {};
export const hear = (event, fn) => { hears[event] = fn; };
if (wv) wv.addEventListener('message', (e) => {
  if (e.data.event) return hears[e.data.event]?.(e.data);
  const w = waiting.get(e.data.id);
  if (!w) return;
  waiting.delete(e.data.id);
  e.data.error ? w.reject(new Error(e.data.error)) : w.resolve(e.data.result);
});
export function call(method, args = {}, files) {
  return new Promise((resolve, reject) => {
    if (!wv) return reject(new Error('Open this page inside the Webby app.'));
    const id = next++;
    waiting.set(id, { resolve, reject });
    if (files) wv.postMessageWithAdditionalObjects({ id, method, args }, files);
    else wv.postMessage({ id, method, args });
  });
}
export const PROJECT_URL = 'https://project.webby.example/';
