# Making a Webby plugin

A plugin adds your own panel, buttons or tools to your copy of Webby. It's a folder with two files, written in plain JavaScript. There's nothing to install or build.

## Start

1. Open **Plugins** from the menu and choose **New plugin**. Webby makes a small working one in `Documents\Webby\Plugins`, and opens its folder.
2. Change `main.js` and save. Webby loads it again by itself.
3. Look under **Messages** in **Plugins** for your `console.log` lines and any mistakes, with the file and line.

To try things without touching your own sites, choose **Open a test project** in **Plugins**.

Already have a folder? Choose **Add a folder**. Webby uses it where it is, so you can keep it in Git.

## plugin.json

```json
{
  "id": "word-count",
  "name": "Word count",
  "version": "1.0.0",
  "by": "Sam",
  "about": "Counts the words on a page",
  "icon": "type",
  "can": ["read"],
  "internet": []
}
```

| | |
| --- | --- |
| `id` | Small letters, numbers and dashes. Keep it the same between versions |
| `name`, `version`, `by`, `about` | Shown in Plugins |
| `icon` | Any [Lucide](https://lucide.dev/icons) icon name |
| `main` | The file to run. `main.js` if you leave it out. It's a module, so it can `import` your other files |
| `can` | `read` to see the open project, `change` to see and change it. Leave it out for neither |
| `internet` | Addresses it may talk to, such as `"https://api.example.com"`. Everything else is blocked |

Webby asks before turning a plugin on, and asks again if `can` or `internet` change.

## On screen

Your plugin is a small web page of its own. Whatever you put in `document.body` is the panel. Buttons and boxes already look like Webby's, in light and dark.

```js
document.body.innerHTML = '<h2>Word count</h2><p id="n"></p>';
webby.panel({ title: 'Word count', width: 280, height: 160 });
```

| | |
| --- | --- |
| `webby.panel({ title, width, height, open })` | Gives the plugin a window. `open: true` shows it straight away |
| `webby.open()`, `webby.close()` | Shows or hides it |
| `webby.button({ label, icon, where }, fn)` | Adds a button. `where` is `tools` (the puzzle menu at the top), `element` (the right-click menu) or `insert` (the Insert panel) |
| `webby.toast(text)` | A short message at the bottom |

To match Webby in your own CSS, use `var(--panel)`, `--field`, `--hover`, `--line`, `--ink`, `--ink-2`, `--ink-3`, `--accent` and `--danger`.

## Reading

Everything here gives back a promise, so use `await`. These need `read`.

| | |
| --- | --- |
| `webby.project()` | `{ name, language, address, pages, page, colors, fonts }`. `page` is the id of the open one |
| `webby.page()` | `{ id, name, slug, title, description, root }`. `root` is the page element with everything in it |
| `webby.selected()` | A list of the chosen elements. Empty if nothing is chosen |
| `webby.element(id)` | One element, or `null` |

An element looks like this:

```js
{
  id: 'k3f9a1', type: 'text', name: 'Title', tag: 'h1',
  class: 'title', classes: [],
  attrs: {},
  styles: { desktop: { color: '#111' }, 'desktop:hover': {}, mobile: {} },
  html: 'Hello'        // words, buttons and custom code
  // or children: []   // boxes, sections and the page
}
```

## Changing

These need `change`. Each call is one step to undo, and works on the open page.

```js
const id = await webby.insert('<h2 style="font-size: 40px">Hello</h2>');
await webby.update(id, { html: 'Hi', styles: { desktop: { color: 'tomato' }, mobile: { 'font-size': '28px' } } });
await webby.select(id);
await webby.remove(id);
```

| | |
| --- | --- |
| `webby.insert(html, { into })` | Turns HTML into elements. Gives back the id of the first. Goes in or after what's chosen, unless you say `into` |
| `webby.update(id, { name, html, styles, attrs, classes, hidden })` | Changes only what you mention. An empty style or attribute is taken off |
| `webby.remove(id)` | Takes it out |
| `webby.select(ids)` | Chooses one or more. Only needs `read` |
| `webby.edit([...])` | Several changes as one step to undo. If one is wrong, none of them happen |

```js
const texts = [];
const look = (el) => { if (el.type === 'text') texts.push(el); (el.children || []).forEach(look); };
look((await webby.page()).root);
await webby.edit(texts.map((el) => ({ do: 'update', id: el.id, styles: { desktop: { 'line-height': '1.6' } } })));
```

`do` is `insert`, `update` or `remove`.

## Listening

```js
webby.on('select', async () => { /* something else is chosen */ });
```

`select`, `change` (anything on the project), `page` (another page is open) and `project` (another project is open). They need `read`. `on` gives back a function that stops it.

## Keeping things

```js
await webby.store.set('count', 3);
await webby.store.get('count', 0);   // 0 if it isn't there yet
```

It stays on this PC, for your plugin only, up to 2 MB. `localStorage` and cookies don't work in a plugin.

## The internet

Put the address in `internet`, then use `fetch` as usual. The other side has to allow requests from any page (CORS), as most public APIs do. For something running on your own PC, `"http://localhost:3000"` works too.

Don't put a secret key in a plugin you share: anyone can read its files.

## Sharing

In **Plugins**, open the menu beside yours and choose **Save as a file to share**. It makes a `.webbyplugin` file, which others can drop on Webby or add with **Add a file**.

## What a plugin can't do

A plugin runs in a sealed frame. It can't read files on the PC, see publishing keys, open windows, load scripts from other sites, or reach any address you didn't list. If it gets stuck in a loop, Webby carries on, and you can turn it off in **Plugins**.

What it adds to a page is part of that page, so code it inserts will run on the finished site.
