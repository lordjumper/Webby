# Webby

**Build websites by dragging, dropping and animating. No code needed, but it's there when you want it.**

Webby is a free-form website builder for Windows. Design on a live page, then publish in one click or export clean HTML, CSS and JS that you own.

![The Webby editor](docs/webby.png)

## Install

1. Download **WebbySetup.exe** from the [latest release](../../releases/latest).
2. Run it. It doesn't need an administrator.

Needs 64-bit Windows 10 (1809 or later) or Windows 11. The setup file isn't signed yet, so Windows may show a warning: choose **More info**, then **Run anyway**.

## How it works

1. **Start** from a template, a blank page, an existing website or a Figma design.
2. **Drag** elements from the left onto the page. Double-click text to change it.
3. **Style and animate** whatever is selected, using the panel on the right.
4. **Preview** with `Ctrl P`.
5. **Publish** to Vercel or Netlify, or **Export** a folder you can host anywhere.

## What it can do

| | |
| --- | --- |
| **Design** | Free layers, grids, themes, dark mode, and separate tablet and phone layouts |
| **Motion** | Keyframe timeline, scroll effects, custom cursors, frame-by-frame animation, live shaders |
| **3D** | Drop in FBX, OBJ, GLB, GLTF or STL files |
| **Reuse** | Save anything as a component and drag it into any project |
| **Pages** | Linked headers and footers, several languages, custom 404 page, redirects, blog |
| **Data** | Supabase, PostgreSQL, MySQL, MongoDB, sign-in, Stripe and other services |
| **Code** | Edit the HTML, CSS and JS of an element, a page or the whole site |
| **Safety net** | Undo, plus earlier versions of every project |

## Keys and passwords

- Webby doesn't host your site or its data. It connects to services you already use.
- Tokens for Vercel, Netlify and Figma are encrypted by Windows and stay on your PC.
- Your site's secret keys go into your host's settings, never into Webby. Publishing stops if it spots one in your files.

## Good to know

- Imported sites keep their layout, text, pictures, video and fonts. Menus, tabs, sliders and common scroll effects are rebuilt. A site's own scripts and 3D scenes aren't copied.
- Components you save to your library stay on your PC and work in every project.
- Only import sites you own or have permission to copy.
- Projects are saved in `Documents\Webby Projects`.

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
- `tools/test`: tests that drive the real app. Run `npm install` there first, then for example `node tools/test/e2e.mjs editing`
- `tools/vendor`: rebuilds the bundled libraries

</details>

Webby is built with [three.js](https://threejs.org), [anime.js](https://animejs.com), [Lenis](https://lenis.dev), [Lottie](https://airbnb.io/lottie), [CodeMirror](https://codemirror.net) and [Lucide](https://lucide.dev). See [their licences](THIRD-PARTY-NOTICES.txt).

## License

Webby is free to use, change and share under the [MIT License](LICENSE).
