// This is a working plugin. Change it and save: Webby loads it again by itself.
// Everything you can do is in GUIDE.md. console.log shows up in Plugins, under Messages.

document.body.innerHTML = `
  <h2>Hello from your plugin</h2>
  <p id="what">Choose something on the page.</p>
  <button class="primary" id="add">Add a card</button>
  <button id="colour">Change its colour</button>
`;
webby.panel({ title: 'My plugin', width: 300, height: 220 });

// say what's selected
async function show() {
  const [first] = await webby.selected();
  document.querySelector('#what').textContent = first ? `You chose ${first.name}.` : 'Choose something on the page.';
}
webby.on('select', show);
show();

// put something on the page
document.querySelector('#add').onclick = async () => {
  await webby.insert(`
    <div style="padding: 24px; border-radius: 16px; background: #f3f1ec; color: #1c1c1c">
      <h3 style="font-size: 24px">A new card</h3>
      <p>Your plugin made this.</p>
    </div>`);
  console.log('Added a card');
};

// change what's selected
document.querySelector('#colour').onclick = async () => {
  const [first] = await webby.selected();
  if (!first) return webby.toast('Choose something first.');
  const hue = Math.floor(Math.random() * 360);
  await webby.update(first.id, { styles: { desktop: { background: `hsl(${hue} 70% 85%)` } } });
};

// a button in the right-click menu
webby.button({ label: 'Make it round', icon: 'circle', where: 'element' }, async () => {
  const [first] = await webby.selected();
  await webby.update(first.id, { styles: { desktop: { 'border-radius': '999px' } } });
});
