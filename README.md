<div align="center">

# Webby

**Draw a website. Make it move. Keep the code.**

A drag-and-drop website builder for Windows, with a keyframe timeline, real 3D and clean HTML at the end.

[**Download for Windows**](../../releases/latest) · [What it can do](#what-it-can-do) · [Build it yourself](#build-it-yourself)

![Three Webby projects open in the editor, with a heading being animated on the timeline](docs/webby.jpg)

</div>

## Make something in five minutes

1. **Start** from a template, a blank page, a website you own or a Figma design.
2. **Drag** elements onto the page. Double-click any text to change it.
3. **Style and animate** what you've selected, using the panel on the right.
4. **Preview** it with `Ctrl P`.
5. **Publish** to Vercel or Netlify, or **export** a tidy folder and host it anywhere.

## Pick a starting point

Every template is an ordinary project, so you can take it apart and change all of it.

![Nine of the templates that come with Webby](docs/templates.jpg)

## What it can do

| | |
| --- | --- |
| 🎨 **Design** | Free layers that stay lined up on any screen, grids, themes, dark mode, and separate tablet and phone layouts |
| 🎬 **Motion** | Keyframe timeline with curves, ready-made movements, paths to follow, scroll effects, custom cursors, frame-by-frame animation, live shaders |
| 🧊 **3D** | Drop in FBX, OBJ, GLB, GLTF or STL files |
| 🧠 **Logic** | Choose something and say what a click does, or join up steps to build more: a notes app, a to-do list, a shop cart, a quiz, a game. Start from small pieces such as a menu, a pop-up or tabs. Keep things in lists and tables, sort steps into named groups, and see what each step does by hovering. Run the page beside its steps to watch them light up, pause and go one at a time, and get mistakes pointed out. Turn several steps into one step of your own and use it again with different settings. No code needed, but you can turn a step into JavaScript, or write your own |
| 🪟 **Screens** | Edit one part of a page at a time, such as a menu, a pop-up or a second step, without changing the finished site |
| 🗂️ **Tabs** | Keep several projects open, and copy and paste between them |
| 🧩 **Reuse** | Save anything to your library, sort it into folders and drag it into any project: components, your own Logic steps, or a whole project to start others from. Share a folder of them as one **pack** |
| 📄 **Pages** | Linked headers and footers, several languages, custom 404 page, redirects, blog |
| 🔌 **Data** | Supabase, PostgreSQL, MySQL, MongoDB, sign-in, Stripe and other services |
| ⌨️ **Code** | Edit the HTML, CSS and JS of an element, a page or the whole site |
| 🎥 **Video** | Save a page or animation as an MP4 or a GIF, in wide, square or tall |
| 📱 **On your phone** | Scan a code to see the page on your phone. It updates as you edit |
| 🧰 **Plugins** | Add your own panels, buttons and tools to Webby in plain JavaScript |
| 🛟 **Safety net** | Undo, copies of a project you can go back to, and a check for hard-to-read text, broken links and phone problems |

## Install

1. Download **WebbySetup.exe** from the [latest release](../../releases/latest).
2. Run it. It doesn't need an administrator.

Needs 64-bit Windows 10 (1809 or later) or Windows 11. The setup file isn't signed yet, so Windows may show a warning: choose **More info**, then **Run anyway**.

After that, Webby tells you when there’s a new version and can install it for you. It checks each download against the checksum on GitHub before running it.

## Keys and passwords

- Webby doesn't host your site or its data. It connects to services you already use.
- Tokens for Vercel, Netlify and Figma are encrypted by Windows and stay on your PC.
- Webby checks GitHub for a new version when it opens, and sends nothing about you. Click the version number in the corner to turn that off. It never installs anything by itself: the button opens the download page.
- **See it on your phone** uses a free, temporary [Cloudflare](https://www.cloudflare.com) address, so those pages pass through Cloudflare. You let each phone in yourself, and the address stops working when you stop sharing. Home Wi-Fi works too, but isn't encrypted.
- Your site's secret keys go into your host's settings, never into Webby. Publishing stops if it spots one in your files.

## Packs

A pack is one file with part of your library in it, to give to anyone with Webby.

- **Make one**: in **Library**, open the menu on a folder and choose **Make a pack from it**.
- **Install one**: choose **Install a pack** on the start screen, or drop the file on Webby. You see what's inside first and pick what to keep. It arrives as a folder in your library.
- **Add a Logic step to your library**: right-click it under **Your own** in Logic. Once saved, it's there in every project.
- **Save a project as a starter** from the menu, and it's on the start screen next to the templates. Its web address, redirects, Supabase details and visitor counters stay behind, but its words, pictures and forms come along.
- Webby marks anything in a pack that has code in it. That code can't run inside Webby, but it does run on your finished site, so only install it if you trust who made it.

## Plugins

A plugin is a folder with a `plugin.json` and a `main.js`. Open **Plugins** from the menu and choose **New plugin** for a small working one to change. Webby loads it again each time you save, shows its messages and mistakes, and has a test project so your own sites stay as they are.

Each plugin runs in a sealed frame. It can't reach your files or keys, and Webby asks you before it sees your project or talks to an address on the internet. The [guide](docs/plugins.md) has everything it can do.

## Good to know

- Open **Logic** with `Ctrl L`. It belongs to the page it's on, and runs in the preview and on your finished site. Answers to a quiz or game are in the page's files, so a determined visitor can find them.
- For something simple, choose an element and open **Actions** on the right. Webby makes the steps for you.
- You can paste rows from a spreadsheet into a list or table.
- Change any keyboard shortcut from the menu, under **Keyboard shortcuts**.
- In Logic, `Ctrl Enter` runs the page beside its steps. `F8` pauses and `F10` takes one step.
- To make your own step in Logic, choose a few steps and press **Make one step**. The pencil opens it again, and saving changes every place it's used.
- Right-click a step and choose **Turn into code** to see it as JavaScript. Not every step can be turned into code.
- The book icon in a custom code step opens a guide, with examples you can put straight in.
- Webby stops drawing while it’s minimised, so it stays out of the way of games and other work.
- Videos have no sound, and embedded players such as YouTube may not play in them.
- Everything you make is in `Documents\Webby`, in **Projects**, **Plugins** and **Exports**. If you have the separate folders from an older version, Webby offers to move them there.
- Each project has its own folder, with a file named after it, such as `My shop.webby`. Older projects called `site.webby` still open, and are renamed the next time they're saved. What you save to your library stays on your PC, unless you put it in a pack and share it.
- There are two ways to bring in a site. **Copy it exactly** keeps its animations and 3D. **Take it apart** turns it into elements you can move and restyle; a moving background keeps running, but other complex animation is simplified.
- Double-click an exact copy to change it: 3D shapes, materials, lights and cameras (sites made with three.js), any element's look, colours and fonts across the page, words, links, pictures, videos, speed, and the code itself.
- An exact copy runs in a sealed frame. It can't see the rest of your site or reach the internet, so its forms and live data don't work. It needs a web host; it won't run by double-clicking the file.
- Links between copied pages work. Links to pages you didn't copy do nothing, unless you turn on **Open the original site** in the page settings.
- Only import sites you own or have permission to copy.

## Build it yourself

You need the [.NET 10 SDK](https://dotnet.microsoft.com/download) and, for the setup file, [Inno Setup 6](https://jrsoftware.org/isinfo.php).

```
dotnet publish src/Webby -c Release --self-contained -o dist/Webby
iscc installer/webby.iss
```

<details>
<summary>Where things are</summary>

- `src/Webby`: the Windows app
- `src/Webby/ui`: the editor, and in `runtime`, the code exported sites use
- `tools/test`: tests that drive the real app. Run `npm install` there first, then `node tools/test/all.mjs` for all of them, several at a time, or name the ones you want: `node tools/test/all.mjs screens logic`
- `tools/vendor`: rebuilds the bundled libraries

</details>

Webby is built with [three.js](https://threejs.org), [anime.js](https://animejs.com), [Lenis](https://lenis.dev), [Lottie](https://airbnb.io/lottie), [CodeMirror](https://codemirror.net) and [Lucide](https://lucide.dev). See [their licences](THIRD-PARTY-NOTICES.txt).

## License

Webby is free to use, change and share under the [MIT License](LICENSE).
