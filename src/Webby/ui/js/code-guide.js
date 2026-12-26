// What custom code can do in a step, with examples to put in. Each is [title, words, code, 'step' when it's a whole step]
import { h, icon } from './util.js';
import { fill } from './controls.js';
export const GUIDE = [
  ['Inputs', [
    ['A name is an input', 'Each name in the brackets gets a dot and a box on the step.', 'function greet(name) {\n  return `Hello ${name}`;\n}\n', 'step'],
    ['When the box is empty', 'Add = and something to use instead.', 'function addTax(price, rate = 20) {\n  return price + price * rate / 100;\n}\n', 'step'],
    ['Something on the page', 'Start the name with $ and the box lets you choose an element. It can be empty, so check first.', "function makeBigger($photo) {\n  if (!$photo) return;\n  $photo.style.scale = '1.2';\n}\n", 'step'],
    ['Numbers', 'A box with only a number in it arrives as a number, so you can add it up. Anything else is text.', 'const amount = Number(price) || 0;'],
    ['Lists', 'A list from another step arrives as a list. One typed in a box is text, so split it at the commas.', "function longest(words) {\n  const list = Array.isArray(words) ? words : String(words).split(',');\n  return list.map((w) => String(w).trim()).sort((a, b) => b.length - a.length)[0];\n}\n", 'step'],
    ['Tables', 'A table arrives as a list of rows. Use the name of a column to read it.', 'function addUp(rows = []) {\n  let total = 0;\n  for (const row of rows) total += Number(row.price) || 0;\n  return total;\n}\n', 'step']]],
  ['Outputs', [
    ['Give back one thing', 'Return it, and the step gets a dot called Result.', 'return total;'],
    ['Give back several', 'Put names in curly brackets. Each one gets its own dot.', 'function split(bill, people = 2) {\n  const each = bill / people;\n  return { each, total: bill };\n}\n', 'step']]],
  ['Ways out', [
    ['Go one way or another', 'Each go with a name in quotes adds a way out to the step.', "function checkAge(age) {\n  if (age >= 18) return go('Old enough');\n  return go('Too young');\n}\n", 'step'],
    ['Take values along', 'Add curly brackets after the name.', "function findFirst(list = [], letter = 'a') {\n  const found = list.find((x) => String(x).startsWith(letter));\n  if (!found) return go('Nothing');\n  return go('Found', { found });\n}\n", 'step'],
    ['Choose the name as you go', 'Both names need to be written out in quotes.', "return go(score > 10 ? 'Won' : 'Lost');"]]],
  ['The page', [
    ['Change words', 'textContent shows exactly what you give it.', "function setWords($text, words = '') {\n  if ($text) $text.textContent = words;\n}\n", 'step'],
    ['Change a style', 'Names have no dashes: background-color is backgroundColor.', "$box.style.backgroundColor = 'tomato';"],
    ['Move something smoothly', 'The first part is what changes. The second is how long, in thousandths of a second.', "function wobble($box) {\n  $box?.animate({ rotate: ['0deg', '4deg', '-4deg', '0deg'] }, { duration: 400 });\n}\n", 'step'],
    ['Read what was typed', 'value is what’s in a field right now.', "function readField($field) {\n  return $field ? $field.value : '';\n}\n", 'step'],
    ['Find other elements', 'Looks inside an element. Every heading here is an h2.', "function countHeadings($section) {\n  return $section ? $section.querySelectorAll('h2').length : 0;\n}\n", 'step']]],
  ['Waiting', [
    ['Wait a moment', 'Put async in front of function, then await. The next step waits too.', 'async function pause(seconds = 1) {\n  await new Promise((done) => setTimeout(done, seconds * 1000));\n}\n', 'step'],
    ['Get something from the web', 'The other site has to allow it. Never put a secret key here, because visitors can read this code.', "async function getData(address) {\n  try {\n    const answer = await fetch(address);\n    if (!answer.ok) return go('Failed');\n    const data = await answer.json();\n    return go('Got it', { data });\n  } catch {\n    return go('Failed');\n  }\n}\n", 'step']]],
  ['Remembering', [
    ['Until the page closes', 'Anything above the function stays between runs.', 'let times = 0;\n\nfunction count() {\n  times += 1;\n  return times;\n}\n', 'step'],
    ['For next time', 'Stays on the visitor’s own device. Some browsers block it, so keep the try.', "function countVisits() {\n  let visits = 1;\n  try {\n    visits = Number(localStorage.getItem('visits') || 0) + 1;\n    localStorage.setItem('visits', visits);\n  } catch {}\n  return visits;\n}\n", 'step']]],
  ['Handy bits', [
    ['Round a number', 'Two places, as for money.', 'const tidy = Math.round(amount * 100) / 100;'],
    ['A random number', 'From 1 to 6 here.', 'const dice = Math.floor(Math.random() * 6) + 1;'],
    ['Today', 'Written the way the visitor’s device writes it.', 'const today = new Date().toLocaleDateString();'],
    ['Check what’s happening', 'Shows up in the browser’s console. Run also shows what each line is carrying.', "console.log('Got this far');"]]],
  ['Good to know', [
    ['Only the first function is the step', 'Others underneath can help it.', 'function area(width = 1, height = 1) {\n  return times(width, height);\n}\n\nfunction times(a, b) {\n  return a * b;\n}\n', 'step'],
    ['Used as a sum', 'With nothing joined to its start, a step runs whenever its answer is needed. It can’t be async then.', 'function double(number = 0) {\n  return number * 2;\n}\n', 'step'],
    ['When it goes wrong', 'The steps after it don’t run. The page carries on, and Run shows the mistake on the step.', "throw new Error('No price given');"]]]];
// use(code, whole) puts an example in
export function codeGuide(use, close) {
  const list = h('div', { class: 'cg-list' }), search = h('input', { class: 'in', type: 'search', placeholder: 'Search the guide', 'aria-label': 'Search the guide', oninput: () => paint(), onkeydown: (e) => { if (e.key === 'Escape' && search.value) { e.stopPropagation(); search.value = ''; paint(); } } });
  const paint = () => {
    const q = search.value.trim().toLowerCase().split(/\s+/).filter(Boolean), hit = (g, x) => { const all = ` ${[g, ...x.slice(0, 3)].join(' ').replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase().replace(/[^\p{L}\p{N}$]+/gu, ' ')}`; return q.every((w) => all.includes(` ${w}`)); };
    const found = GUIDE.map(([g, l]) => [g, l.filter((x) => hit(g, x))]).filter(([, l]) => l.length);
    fill(list, found.length ? found.flatMap(([g, l]) => [h('h3', {}, g), ...l.map(([t, words, code, whole]) => h('section', {}, h('strong', {}, t), h('p', {}, words), h('pre', {}, code.trimEnd()), h('button', { class: 'btn small', title: whole ? 'Swaps your code for this. Ctrl Z brings yours back' : 'Goes where the cursor is', onclick: () => use(code, !!whole) }, icon(whole ? 'replace' : 'plus', 13), whole ? 'Use this' : 'Put it in')))]) : h('p', { class: 'hint' }, 'Nothing found. Try another word.'));
    list.scrollTop = 0;
  };
  paint(); return h('aside', { class: 'cg', 'aria-label': 'Code guide' }, h('header', {}, search, h('button', { class: 'ib', title: 'Close the guide', 'aria-label': 'Close the guide', onclick: close }, icon('x', 15))), list);
}
