// Ready-made games: a section for the page, plus the logic that runs it
import { N } from './model.js';
import { defaults } from './logic-nodes.js';

const Box = (name, css, children = [], x = {}) => N('box', name, css, { children, ...x });
const T = (name, html, css = '', x = {}) => N('text', name, `font-size:18px;${css}`, { html, ...x });
const H = (name, html, css = '') => N('heading', name, `font-size:clamp(32px, 5vw, 52px);line-height:1.05;text-align:center;${css}`, { html });
const B = (name, html, css = '', x = {}) => N('button', name, `padding:14px 24px;border-radius:10px;background:var(--accent);color:var(--on-accent);font-size:17px;font-weight:600;cursor:pointer;transition:filter .15s, transform .1s;${css}`, { tag: 'button', html, hover: 'filter:brightness(1.1)', css: '&:active { transform: scale(.96); }\n&:disabled { opacity: .45; cursor: default; }', ...x });
const Field = (name, attrs) => N('input', name, 'width:100%;padding:14px 16px;background:var(--bg);border:1px solid var(--line);border-radius:10px;font-size:18px', { tag: 'input', attrs: { 'aria-label': name, autocomplete: 'off', ...attrs }, focus: 'border-color:var(--accent)' });
const Sec = (name, children) => N('section', name, 'display:flex;flex-direction:column;align-items:center;gap:24px;padding:96px 24px', { children });

function plan() {
  let k = 0; const vars = [], nodes = [], wires = [];
  const id = () => `s${++k}`;
  return {
    vars, nodes, wires,
    value: (name, type, value, keep) => { const v = { id: id(), name, type, value, keep: !!keep }; vars.push(v); return v.id; },
    at: (x, y, t, p = {}) => { const n = { id: id(), t, x: x * 290, y: y * 60, p: { ...defaults(t), ...p } }; nodes.push(n); return n.id; },
    go: (...steps) => { for (let i = 1; i < steps.length; i++) { const [from, port = 'out'] = [].concat(steps[i - 1]), to = [].concat(steps[i])[0]; wires.push({ from, port, to, into: 'in' }); } },
    feed: (from, to, into, port = 'out') => wires.push({ from, port, to, into }),
  };
}

function wordGame() {
  const g = plan(), LETTERS = 5, ROWS = 6;
  const tile = () => Box('Tile', 'display:grid;place-items:center;width:clamp(44px, 14vw, 60px);height:clamp(44px, 14vw, 60px);border:2px solid var(--line);border-radius:8px;font-size:28px;font-weight:700;text-transform:uppercase');
  const board = Box('Board', 'display:grid;gap:6px', Array.from({ length: ROWS }, (_, i) => Box(`Row ${i + 1}`, 'display:flex;gap:6px', Array.from({ length: LETTERS }, tile))));
  const key = (t) => N('button', t, `flex:${t.length > 1 ? 1.6 : 1} 1 0;min-width:0;height:54px;border-radius:7px;background:var(--surface);color:var(--ink);font-size:${t.length > 1 ? 13 : 16}px;font-weight:600;cursor:pointer`, { tag: 'button', html: t, css: '&:active { transform: scale(.94); }', hover: 'filter:brightness(.94)' });
  const keys = Box('Letter buttons', 'display:grid;gap:6px;width:min(100%, 500px)', ['QWERTYUIOP', 'ASDFGHJKL', '+ZXCVBNM-'].map((r, i) => Box(`Keys ${i + 1}`, 'display:flex;gap:5px', [...r].map((c) => key({ '+': 'Enter', '-': 'Del' }[c] || c)))));
  const say = T('Message', 'Guess the five-letter word', 'text-align:center;min-height:28px;color:var(--muted)'), again = B('Play again', 'Play again', 'display:none', { css: '&.is-shown { display: block; }\n&:active { transform: scale(.96); }' });
  const words = g.value('words', 'list', ['PLANT', 'BREAD', 'CLOUD', 'TIGER', 'MUSIC', 'LEMON', 'RIVER', 'CHAIR', 'STORM', 'PIANO']), answer = g.value('answer', 'text', ''), guess = g.value('guess', 'text', ''), line = g.value('row', 'number', 1), on = g.value('playing', 'yesno', true);
  const load = g.at(0, 0, 'load'), rnd = g.at(0, 2, 'list', { v: '{words}', op: 'random' }), setA = g.at(1, 0, 'set', { var: answer }); g.go(load, setA); g.feed(rnd, setA, 'v');
  const press = g.at(0, 7, 'key'), tap = g.at(0, 10, 'click', { el: keys.id }), ok = g.at(1, 7, 'if', { a: '{playing}', op: 'yes' }), typed = g.at(2, 7, 'typing', { var: guess, n: String(LETTERS) }); g.go(press, ok); g.go(tap, ok); g.go([ok, 'yes'], typed);
  const fill = g.at(3, 3, 'fill', { el: board.id, v: '{guess}', row: '{row}' }), check = g.at(3, 7.6, 'check', { el: board.id, keys: keys.id, row: '{row}' }), shake = g.at(3, 16, 'move', { el: board.id, op: 'shake' }); g.go([typed, 'typed'], fill); g.go([typed, 'sent'], check); g.go([typed, 'short'], shake);
  const stop = g.at(4, 3, 'set', { var: on, v: 'no' }), rest = g.at(5, 3, 'wait', { n: '0.7' }), win = g.at(6, 3, 'text', { el: say.id, v: 'You got it in {row}!' }), yay = g.at(7, 3, 'sound', { op: 'win' }), more = g.at(8, 3, 'show', { el: again.id }); g.go([check, 'right'], stop, rest, win, yay, more);
  const clear = g.at(4, 9, 'set', { var: guess, op: 'reset' }), next = g.at(5, 9, 'set', { var: line, op: 'add', v: '1' }), last = g.at(6, 9, 'if', { a: '{row}', op: 'more', b: String(ROWS) }), end = g.at(7, 9, 'set', { var: on, v: 'no' }), lost = g.at(8, 9, 'text', { el: say.id, v: 'It was {answer}' }), more2 = g.at(9, 9, 'show', { el: again.id }); g.go([check, 'wrong'], clear, next, last); g.go([last, 'yes'], end, lost, more2);
  const re = g.at(0, 16, 'click', { el: again.id }), go = g.at(1, 16, 'go', { to: 'again' }); g.go(re, go);
  return { ...g, section: Sec('Word game', [H('Title', 'Word game'), say, board, keys, again]) };
}

function shop() {
  const g = plan(), goods = [['Mug', 14, '#e07a5f'], ['Notebook', 9.5, '#3d5a80'], ['Tote bag', 22, '#81b29a']];
  const names = g.value('products', 'list', goods.map((x) => x[0])), prices = g.value('prices', 'list', goods.map((x) => String(x[1]))), counts = g.value('amounts', 'list', goods.map(() => '0'), true), codeV = g.value('discount', 'number', 0), sum = g.value('subtotal', 'number', 0), total = g.value('total', 'number', 0), name = g.value('name', 'text', ''), amount = g.value('amount', 'number', 0), price = g.value('price', 'number', 0);
  const small = (n, html, label) => N('button', n, 'width:34px;height:34px;border-radius:9px;border:1px solid var(--line);background:var(--bg);color:var(--ink);font-size:18px;line-height:1;cursor:pointer', { tag: 'button', html, attrs: { type: 'button', 'aria-label': label }, hover: 'border-color:var(--ink)', css: '&:active { transform: scale(.92); }' });
  const products = Box('Products', 'display:grid;grid-template-columns:repeat(3, minmax(0, 1fr));gap:20px;width:100%', goods.map(([t, p, c]) => Box(t, 'display:flex;flex-direction:column;gap:12px', [Box('Picture (swap me)', `height:180px;border-radius:14px;background:${c}`), Box('Details', 'display:flex;justify-content:space-between;gap:10px', [T('Name', t, 'font-weight:600'), T('Price', `$${p.toFixed(2)}`)]), B('Add to cart', 'Add to cart', 'width:100%')])), { mobile: 'grid-template-columns:minmax(0, 1fr)' });
  const less = small('Less', '−', 'One less {name}'), more = small('More', '+', 'One more {name}'), rowBox = Box('Cart row', 'display:flex;align-items:center;gap:12px;padding:14px 0;border-width:0 0 1px 0;border-style:solid;border-color:var(--line)', [T('Row name', '{name}', 'flex:1;font-weight:600'), less, T('Row amount', '{amount}', 'min-width:22px;text-align:center'), more, T('Row price', '{item as money}', 'min-width:84px;text-align:right')]);
  const none = T('Empty cart', 'Your cart is empty.', 'color:var(--muted);padding:14px 0'), rows = Box('Cart rows', '', [rowBox]), field = Field('Discount code', { type: 'text', name: 'code', placeholder: 'Try WELCOME10' }), form = N('form', 'Discount form', 'display:flex;gap:10px', { children: [field, B('Use code', 'Use', 'background:var(--ink);color:var(--bg)', { attrs: { type: 'submit' } })] }), said = T('Discount message', '&nbsp;', 'min-height:26px;font-size:16px;color:var(--muted)'), sumT = T('Total', 'Total $0.00', 'font-size:26px;font-weight:700');
  const mail = Field('Email', { type: 'email', name: 'email', required: true, placeholder: 'you@example.com' }), pay = B('Order', 'Place order', 'width:100%', { attrs: { type: 'submit' } }), order = N('form', 'Order form', 'display:grid;gap:10px', { children: [mail, pay] }), thanks = T('Thank you', 'Thank you!', 'display:none;padding:20px;border-radius:12px;background:var(--surface);font-weight:600', { css: '&.is-shown { display: block; }' });
  const cart = Box('Cart', 'display:grid;gap:16px;width:min(100%, 520px)', [H('Cart title', 'Your cart', 'font-size:30px;text-align:left'), none, rows, form, said, sumT, order, thanks]);
  // buttons change the amounts, then everything is worked out again
  const load = g.at(0, 0, 'load'), first = g.at(1, 0, 'call', { name: 'show cart' }); g.go(load, first);
  const change = (y, el, way, op, port, words) => { const c = g.at(0, y, 'click', { el }), was = g.at(1, y + 4, 'list', { v: '{amounts}' }), calc = g.at(2, y + 4, 'math', { op, b: '1' }), put = g.at(3, y, 'set', { var: counts, op: 'put' }), next = g.at(4, y, 'call', { name: 'show cart' }); g.go(c, put, next); g.feed(c, was, 'n', port); g.feed(was, calc, 'a'); g.feed(c, put, 'n', port); g.feed(calc, put, 'v'); if (words) g.go(next, g.at(5, y, 'message', { v: words })); };
  change(6, products.id, 0, 'add', 'place', 'Added to your cart'); change(15, more.id, 0, 'add', 'tag'); change(24, less.id, 0, 'sub', 'tag');
  const Y = 34, told = g.at(0, Y, 'named', { name: 'show cart' }), zero = g.at(1, Y, 'set', { var: sum, v: '0' }), wipe = g.at(2, Y, 'empty', { el: rowBox.id }), loop = g.at(3, Y, 'each', { v: '{amounts}' }), any = g.at(4, Y, 'if', { op: 'more', b: '0' }), setN = g.at(5, Y, 'set', { var: name }), pickN = g.at(4, Y + 6, 'list', { v: '{products}' }), setP = g.at(6, Y, 'set', { var: price }), pickP = g.at(5, Y + 6, 'list', { v: '{prices}' }), setA = g.at(7, Y, 'set', { var: amount }), rowSum = g.at(7, Y + 6, 'math', { a: '{price}', op: 'mul', b: '{amount}' }), addUp = g.at(8, Y, 'set', { var: sum, op: 'add' }), copy = g.at(9, Y, 'make', { el: rowBox.id });
  g.go(told, zero, wipe, loop); g.go([loop, 'each'], any); g.go([any, 'yes'], setN, setP, setA, addUp, copy); g.feed(loop, any, 'a', 'item'); g.feed(loop, pickN, 'n', 'count'); g.feed(pickN, setN, 'v'); g.feed(loop, pickP, 'n', 'count'); g.feed(pickP, setP, 'v'); g.feed(loop, setA, 'v', 'item'); g.feed(rowSum, addUp, 'v'); g.feed(rowSum, copy, 'item'); g.feed(loop, copy, 'tag', 'count');
  const Z = 46, off = g.at(3, Z + 6, 'math', { a: '{subtotal}', op: 'pct', b: '{discount}' }), left = g.at(4, Z + 6, 'math', { a: '{subtotal}', op: 'sub' }), setT = g.at(4, Z, 'set', { var: total }), showT = g.at(5, Z, 'text', { el: sumT.id, v: 'Total {total as money}' }), isNone = g.at(6, Z, 'if', { a: '{subtotal}', op: 'is', b: '0' }), hideN = g.at(7, Z - 1, 'show', { el: none.id }), showN = g.at(7, Z + 4, 'show', { el: none.id, op: 'hide' }), lock = g.at(8, Z - 1, 'able', { el: pay.id }), open = g.at(8, Z + 4, 'able', { el: pay.id, op: 'on' });
  g.go([loop, 'done'], setT, showT, isNone); g.go([isNone, 'yes'], hideN, lock); g.go([isNone, 'no'], showN, open); g.feed(off, left, 'b'); g.feed(left, setT, 'v');
  const W = 60, used = g.at(0, W, 'enter', { el: form.id }), good = g.at(1, W, 'if', { op: 'oneof', b: 'WELCOME10' }), ten = g.at(2, W - 1, 'set', { var: codeV, v: '10' }), yes = g.at(3, W - 1, 'text', { el: said.id, v: '10% off, enjoy!' }), again = g.at(4, W - 1, 'call', { name: 'show cart' }), no = g.at(2, W + 5, 'text', { el: said.id, v: 'That code doesn’t work.' }), shake = g.at(3, W + 5, 'move', { el: form.id, op: 'shake' }); g.go(used, good); g.feed(used, good, 'a', 'text'); g.go([good, 'yes'], ten, yes, again); g.go([good, 'no'], no, shake);
  const Q = 71, sent = g.at(0, Q, 'enter', { el: order.id }), ty = g.at(1, Q, 'text', { el: thanks.id, v: 'Thank you! Your order of {total as money} is on its way.' }), see = g.at(2, Q, 'show', { el: thanks.id }), party = g.at(3, Q, 'confetti'), blank = g.at(4, Q, 'set', { var: counts, op: 'reset' }), redo = g.at(5, Q, 'call', { name: 'show cart' }); g.go(sent, ty, see, party, blank, redo);
  return { ...g, section: Sec('Shop', [H('Title', 'Shop'), Box('Shop floor', 'display:grid;gap:56px;width:min(100%, 960px);justify-items:center', [products, cart])]) };
}

function quiz() {
  const g = plan(), ask = H('Question', 'First question'), score = T('Score', 'Question 1 of 3', 'color:var(--muted)'), choice = (i) => N('button', `Answer ${i}`, 'width:100%;padding:18px 20px;border:1px solid var(--line);border-radius:12px;background:var(--bg);color:var(--ink);font-size:18px;font-weight:500;text-align:left;cursor:pointer', { tag: 'button', html: `Answer ${i}`, hover: 'border-color:var(--accent)', css: '&:active { transform: scale(.98); }' });
  const all = Box('Answers', 'display:grid;gap:10px;width:min(100%, 460px)', [1, 2, 3, 4].map(choice)), say = T('Result', '&nbsp;', 'min-height:28px;font-weight:600;text-align:center'), again = B('Play again', 'Play again', 'display:none', { css: '&.is-shown { display: block; }\n&:active { transform: scale(.96); }' });
  g.value('questions', 'list', ['Which planet has the shortest day?', 'What is the capital of Australia?', 'How many hearts does an octopus have?']); g.value('choices', 'list', ['Earth / Jupiter / Mars', 'Sydney / Melbourne / Canberra', 'One / Two / Three']); g.value('answers', 'list', ['Jupiter', 'Canberra', 'Three']);
  const num = g.value('number', 'number', 1), pts = g.value('score', 'number', 0);
  const load = g.at(0, 0, 'load'), tell = g.at(1, 0, 'call', { name: 'show question' }); g.go(load, tell);
  const named = g.at(0, 4, 'named', { name: 'show question' }), q = g.at(0, 8, 'list', { v: '{questions}', n: '{number}' }), cs = g.at(1, 9, 'list', { v: '{choices}', n: '{number}' }), cut = g.at(2, 9, 'change', { op: 'split', n: '/' }), total = g.at(3, 9, 'list', { v: '{questions}', op: 'count' });
  const t1 = g.at(1, 4, 'text', { el: ask.id }), t2 = g.at(2, 4, 'fill', { el: all.id }), t3 = g.at(4, 4, 'text', { el: score.id, v: 'Question {number}, score {score}' }); g.go(named, t1, t2, t3); g.feed(q, t1, 'v'); g.feed(cs, cut, 'v'); g.feed(cut, t2, 'v');
  const tap = g.at(0, 15, 'click', { el: all.id }), right = g.at(1, 19, 'list', { v: '{answers}', n: '{number}' }), is = g.at(2, 15, 'if'), up = g.at(3, 14, 'set', { var: pts, op: 'add', v: '1' }), good = g.at(4, 14, 'sound', { op: 'good' }), yes = g.at(5, 14, 'text', { el: say.id, v: 'Right!' }), bad = g.at(3, 20, 'sound', { op: 'bad' }), no = g.at(4, 20, 'text', { el: say.id }), wasIt = g.at(3, 23, 'change', { op: 'trim' });
  g.go(tap, is); g.feed(tap, is, 'a', 'text'); g.feed(right, is, 'b'); g.go([is, 'yes'], up, good, yes); g.go([is, 'no'], bad, no); g.feed(right, wasIt, 'v'); g.feed(wasIt, no, 'v');
  const on = g.at(6, 15, 'set', { var: num, op: 'add', v: '1' }), done = g.at(7, 15, 'if', { a: '{number}', op: 'more' }), end = g.at(8, 14, 'text', { el: ask.id, v: 'You scored {score}' }), hide = g.at(9, 14, 'show', { el: all.id, op: 'hide' }), more = g.at(10, 14, 'show', { el: again.id }), next = g.at(8, 20, 'call', { name: 'show question' }); g.go(yes, on); g.go(no, on, done); g.feed(total, done, 'b'); g.go([done, 'yes'], end, hide, more); g.go([done, 'no'], next);
  const re = g.at(0, 25, 'click', { el: again.id }), go = g.at(1, 25, 'go', { to: 'again' }); g.go(re, go);
  return { ...g, section: Sec('Quiz', [score, ask, all, say, again]) };
}

function guessNumber() {
  const g = plan(), say = T('Hint', 'I’m thinking of a number from 1 to 100', 'text-align:center;min-height:28px'), field = Field('Your guess', { type: 'text', inputmode: 'numeric', name: 'guess', placeholder: '50' }), form = N('form', 'Guess form', 'display:flex;gap:10px;width:min(100%, 360px)', { children: [field, B('Guess', 'Guess', '', { attrs: { type: 'submit' } })] }), count = T('Tries', 'No tries yet', 'color:var(--muted)');
  const ans = g.value('secret', 'number', 0), tries = g.value('tries', 'number', 0), best = g.value('best', 'number', 0, true);
  const load = g.at(0, 0, 'load'), rnd = g.at(0, 3, 'random', { a: '1', b: '100' }), set = g.at(1, 0, 'set', { var: ans }); g.go(load, set); g.feed(rnd, set, 'v');
  const sent = g.at(0, 8, 'enter', { el: form.id }), typed = g.at(0, 12, 'field', { el: field.id }), num = g.at(1, 8, 'if', { op: 'number' }), plus = g.at(2, 8, 'set', { var: tries, op: 'add', v: '1' }), tell = g.at(3, 8, 'text', { el: count.id, v: 'Tries: {tries}' }), same = g.at(4, 8, 'if', { b: '{secret}' }); g.go(sent, num); g.feed(typed, num, 'a'); g.go([num, 'yes'], plus, tell, same); g.feed(typed, same, 'a');
  const won = g.at(5, 5, 'text', { el: say.id, v: 'Yes, it was {secret}!' }), pop = g.at(6, 5, 'move', { el: say.id, op: 'pop' }), snd = g.at(7, 5, 'sound', { op: 'win' }), first = g.at(8, 5, 'if', { a: '{best}', op: 'is', b: '0' }), beat = g.at(9, 8, 'if', { a: '{tries}', op: 'less', b: '{best}' }), keep = g.at(10, 5, 'set', { var: best, v: '{tries}' }), show = g.at(11, 5, 'text', { el: count.id, v: 'Tries: {tries}. Your best: {best}' }); g.go([same, 'yes'], won, pop, snd, first); g.go([first, 'yes'], keep, show); g.go([first, 'no'], beat); g.go([beat, 'yes'], keep); g.go([beat, 'no'], show);
  const high = g.at(5, 12, 'if', { b: '{secret}', op: 'more' }), low = g.at(6, 15, 'text', { el: say.id, v: 'Higher!' }), hi = g.at(6, 11, 'text', { el: say.id, v: 'Lower!' }), clear = g.at(7, 12, 'focus', { el: field.id, op: 'clear' }); g.go([same, 'no'], high); g.feed(typed, high, 'a'); g.go([high, 'yes'], hi, clear); g.go([high, 'no'], low, clear);
  return { ...g, section: Sec('Guess the number', [H('Title', 'Guess the number'), say, form, count]) };
}

function tapGame() {
  const g = plan(), pts = H('Taps', '0'), time = T('Time left', '10 seconds', 'color:var(--muted)'), btn = B('Tap me', 'Tap me', 'padding:28px 48px;font-size:24px;border-radius:999px'), bestT = T('Best', 'Best so far: 0', 'color:var(--muted)');
  const score = g.value('taps', 'number', 0), left = g.value('seconds', 'number', 10), on = g.value('running', 'yesno', false), best = g.value('record', 'number', 0, true);
  const load = g.at(0, 0, 'load'), showBest = g.at(1, 0, 'text', { el: bestT.id, v: 'Best so far: {record}' }); g.go(load, showBest);
  const tap = g.at(0, 5, 'click', { el: btn.id }), over = g.at(1, 5, 'if', { a: '{seconds}', op: 'more', b: '0' }), run = g.at(2, 5, 'set', { var: on, v: 'yes' }), up = g.at(3, 5, 'set', { var: score, op: 'add', v: '1' }), show = g.at(4, 5, 'text', { el: pts.id, v: '{taps}' }), pop = g.at(5, 5, 'move', { el: pts.id, op: 'pop' }); g.go(tap, over); g.go([over, 'yes'], run, up, show, pop);
  const tick = g.at(0, 12, 'every', { n: '1', on: '{running}' }), down = g.at(1, 12, 'set', { var: left, op: 'sub', v: '1' }), say = g.at(2, 12, 'text', { el: time.id, v: '{seconds} seconds' }), end = g.at(3, 12, 'if', { a: '{seconds}', op: 'most', b: '0' }), stop = g.at(4, 12, 'set', { var: on, v: 'no' }), lock = g.at(5, 12, 'able', { el: btn.id }), done = g.at(6, 12, 'text', { el: time.id, v: 'Time! Starting again…' }), rec = g.at(7, 12, 'if', { a: '{taps}', op: 'more', b: '{record}' }), keep = g.at(8, 11, 'set', { var: best, v: '{taps}' }), wait = g.at(9, 12, 'wait', { n: '2' }), go = g.at(10, 12, 'go', { to: 'again' }); g.go(tick, down, say, end); g.go([end, 'yes'], stop, lock, done, rec); g.go([rec, 'yes'], keep, wait); g.go([rec, 'no'], wait, go);
  return { ...g, section: Sec('Tap game', [time, pts, btn, bestT]) };
}
export const STARTERS = [{ key: 'word', name: 'Word game', icon: 'spell-check', make: wordGame }, { key: 'shop', name: 'Shop cart', icon: 'shopping-cart', make: shop }, { key: 'quiz', name: 'Quiz', icon: 'circle-question-mark', make: quiz }, { key: 'number', name: 'Guess the number', icon: 'hash', make: guessNumber }, { key: 'tap', name: 'Tap game', icon: 'timer', make: tapGame }];

// ---- small everyday things
const Small = (name, html, css = '', x = {}) => B(name, html, 'background:var(--surface);color:var(--ink);' + css, x), Para = (html) => T('Text', html, 'color:var(--muted)');
function menuBit() {
  const g = plan(), btn = B('Menu button', 'Menu'), link = (t) => N('text', t, 'padding:12px 14px;border-radius:8px;font-size:18px;color:var(--ink)', { tag: 'a', html: t, attrs: { href: '#' }, hover: 'background:var(--surface)' }), list = Box('Menu', 'display:grid;gap:4px;width:min(100%, 320px);padding:10px;border:1px solid var(--line);border-radius:14px;background:var(--bg)', ['Home', 'About', 'Contact'].map(link), { away: true });
  g.go(g.at(0, 0, 'click', { el: btn.id }), g.at(1, 0, 'show', { el: list.id, op: 'flip' })); return { ...g, section: Sec('Menu that opens', [btn, list]) };
}
function popupBit() {
  const g = plan(), open = B('Open button', 'Tell me more'), close = Small('Close button', 'Close', 'justify-self:start'), card = Box('Pop-up card', 'display:grid;gap:16px;width:min(100%, 520px);padding:32px;border-radius:18px;background:var(--bg)', [H('Pop-up title', 'A little more', 'font-size:32px;text-align:left'), Para('Put anything you like in here.'), close], { attrs: { role: 'dialog', 'aria-label': 'A little more' } });
  const pop = Box('Pop-up', 'display:none;position:fixed;inset:0;z-index:50;background:rgb(0 0 0 / .55);padding:24px;overflow:auto', [card], { css: '&.is-shown { display: grid; place-items: center; }' });
  g.go(g.at(0, 0, 'click', { el: open.id }), g.at(1, 0, 'show', { el: pop.id })); g.go(g.at(0, 5, 'click', { el: close.id }), g.at(1, 5, 'show', { el: pop.id, op: 'hide' })); g.go(g.at(0, 10, 'key', { key: 'Escape' }), g.at(1, 10, 'show', { el: pop.id, op: 'hide' }));
  return { ...g, section: Sec('Pop-up', [H('Title', 'Something to say'), open, pop]) };
}
function tabsBit() {
  const g = plan(), names = ['Overview', 'Details', 'Support'], btns = names.map((t, i) => Small(`${t} tab`, t, '', { css: '&.is-active { background: var(--accent); color: var(--on-accent); }', ...(i ? {} : { classes: ['is-active'] }) })), panes = names.map((t, i) => Box(t, 'display:grid;gap:12px;width:min(100%, 560px);text-align:center', [H(`${t} title`, t, 'font-size:32px'), Para(`What goes under ${t}.`)], i ? { away: true } : {}));
  btns.forEach((b, i) => g.go(g.at(0, i * 5, 'click', { el: b.id }), g.at(1, i * 5, 'class', { el: b.id, op: 'only', v: 'is-active' }), g.at(2, i * 5, 'show', { el: panes[i].id }), ...panes.filter((_, k) => k !== i).map((p, k) => g.at(3 + k, i * 5, 'show', { el: p.id, op: 'hide' })))); return { ...g, section: Sec('Tabs', [Box('Tab buttons', 'display:flex;flex-wrap:wrap;justify-content:center;gap:8px', btns), ...panes]) };
}
function counterBit() {
  const g = plan(), out = H('Count', '0'), less = Small('Less', '−', '', { attrs: { 'aria-label': 'One less' } }), more = B('More', '+', '', { attrs: { 'aria-label': 'One more' } }), n = g.value('count', 'number', 0);
  [[more, 'add'], [less, 'sub']].forEach(([b, op], i) => g.go(g.at(0, i * 5, 'click', { el: b.id }), g.at(1, i * 5, 'set', { var: n, op, v: '1' }), g.at(2, i * 5, 'text', { el: out.id, v: '{count}' }))); return { ...g, section: Sec('Counter', [out, Box('Buttons', 'display:flex;gap:10px', [less, more])]) };
}
function thanksBit() {
  const g = plan(), form = N('form', 'Form', 'display:grid;gap:12px;width:min(100%, 420px)', { children: [Field('Your name', { type: 'text', name: 'name', placeholder: 'Your name', required: true }), Field('Email', { type: 'email', name: 'email', placeholder: 'you@example.com', required: true }), B('Send', 'Send', '', { attrs: { type: 'submit' } })] }), thanks = Box('Thank you', 'display:grid;gap:8px;padding:28px;border-radius:16px;background:var(--surface);text-align:center', [H('Thank you title', 'Thank you!', 'font-size:32px'), Para('We’ll be in touch soon.')], { away: true, attrs: { role: 'status' } });
  g.go(g.at(0, 0, 'enter', { el: form.id }), g.at(1, 0, 'show', { el: form.id, op: 'hide' }), g.at(2, 0, 'show', { el: thanks.id })); return { ...g, section: Sec('Thank-you message', [H('Title', 'Say hello'), form, thanks]) };
}
export const EVERYDAY = [{ key: 'menu', name: 'Menu that opens', icon: 'menu', make: menuBit }, { key: 'popup', name: 'Pop-up', icon: 'app-window', make: popupBit }, { key: 'tabs', name: 'Tabs', icon: 'panel-top', make: tabsBit }, { key: 'counter', name: 'Counter', icon: 'circle-plus', make: counterBit }, { key: 'thanks', name: 'Thank-you message', icon: 'circle-check', make: thanksBit, note: 'Added to the bottom of your page. It says thank you, but doesn’t send the answers anywhere yet.' }];
