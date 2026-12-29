// What each logic step looks like. runtime/webby-logic.js has what each one does.
import { expand } from './logic-own.js';
import { screenParts } from './model.js';
import { findSecret, likelyKeys } from './secrets.js';
const val = (k, l, d = '', x = {}) => ({ k, l, t: 'val', d, ...x });
const line = (k, l, ph, d = '', x = {}) => ({ k, l, t: 'text', d, ph, ...x });
const elem = (l = 'Element', k = 'el', x = {}) => ({ k, l, t: 'el', d: '', ...x });
const pick = (k, l, o, x = {}) => ({ k, l, t: 'pick', o, d: o[0][0], ...x });
const which = (l = 'Value') => ({ k: 'var', l, t: 'var', d: '' });
const table = () => ({ k: 'var', l: 'Table', t: 'var', d: '', kind: 'table' }), column = (l = 'Column', k = 'col', x = {}) => ({ k, l, t: 'col', d: 'id', ...x });
const whichRow = () => [pick('find', 'Find by', [['id', 'Row id'], ['n', 'Row number']]), val('id', (p) => (p.find === 'n' ? 'Row number' : 'Row id'), '', { need: 'to know which row' })];
const on = (...ops) => ({ when: (p) => ops.includes(p.op) }), off = (...ops) => ({ when: (p) => !ops.includes(p.op) });
const TESTS = [['is', 'is'], ['not', 'is not'], ['more', 'is more than'], ['less', 'is less than'], ['least', 'is at least'], ['most', 'is at most'], ['has', 'contains'], ['starts', 'starts with'], ['ends', 'ends with'], ['oneof', 'is one of'], ['empty', 'is empty'], ['full', 'is not empty'], ['yes', 'is yes'], ['no', 'is no'], ['number', 'is a number'], ['email', 'is an email address']];
const test = [val('a', 'This', '', { ph: 'Text, number or {value}', need: 'something to check' }), pick('op', '', TESTS), val('b', 'That', '', off('empty', 'full', 'yes', 'no', 'number', 'email'))];
// what the site has under Data: its tables, and how people can sign in
let SITE = () => ({ db: '', tables: [], auth: false, ways: [], check: false });
export const knowSite = (f) => { SITE = f; };
export const theSite = () => SITE();
export const dbFields = (name) => fieldsOf(name);
const dbTable = () => ({ k: 'table', l: 'Table', t: 'dbtable', d: '' }), dbCol = (l, k, none, x = {}) => ({ k, l, t: 'dbcol', d: '', none, ...x });
const fieldsOf = (name) => (SITE().tables.find((t) => t.name === name)?.fields || []).filter((f) => !f.hidden && !f.locked);
const TRIED = [['out', 'It worked'], ['failed', 'It didn’t']], WRONG = ['error', 'What went wrong'];
const NEXT = [['out', 'Next']], small = (p) => p.to !== 'again' && p.where === 'window';

// steps that can do several of the same thing. Each extra one keeps its boxes under the same names with _2, _3 and so on
const CHECK = ['a', 'op', 'b'];
export const MORE = { set: ['var', 'op', 'n', 'v'], text: ['el', 'v'], show: ['el', 'op'], class: ['el', 'op', 'v'], able: ['el', 'op'], setrow: ['col', 'op', 'v'], if: CHECK, test: CHECK };
const MORE_SAY = { set: 'Another value', setrow: 'Another column', if: 'Another check', test: 'Another check' };
export const moreSay = (n) => MORE[n.t] && (MORE_SAY[n.t] || 'Another element');
export const PART = '>as'; // a box fed by a line keeps the part of it to use, such as {this.name}, under its own name with this on the end

export const GROUPS = [['event', 'When'], ['flow', 'Decide'], ['action', 'Do'], ['value', 'Work out'], ['table', 'Tables'], ['data', 'Database and sign-in'], ['game', 'Games'], ['own', 'Your own'], ['note', 'Notes']];
// f: settings, out: ways to go next, gives: values it hands on, say: what it does, in a sentence anyone can follow
export const NODES = {
  load: { g: 'event', l: 'When the page opens', i: 'play', say: 'Runs once, as soon as someone opens the page.' },
  click: { g: 'event', l: 'When clicked', i: 'mouse-pointer-click', f: [elem()], gives: [['text', 'Its text'], ['place', 'Its place'], ['tag', 'Its tag']], say: 'Runs when someone clicks an element. Point it at a group to catch every button inside.' },
  hover: { g: 'event', l: 'When hovered', i: 'mouse-pointer-2', f: [elem()], out: [['out', 'Pointer goes on'], ['leave', 'Pointer goes off']], gives: [['text', 'Its text'], ['tag', 'Its tag']], say: 'Runs when the mouse moves on or off an element.' },
  enter: { g: 'event', l: 'When a form is sent', i: 'corner-down-left', f: [elem('Form or field')], gives: [['text', 'What was typed'], ['tag', 'Its tag']], say: 'Runs when someone sends a form, or presses Enter in a field.' },
  type: { g: 'event', l: 'When someone types', i: 'text-cursor-input', f: [elem('Field')], gives: [['text', 'What was typed'], ['tag', 'Its tag']], say: 'Runs on every letter typed in a field, or when a box or list is changed.' },
  key: { g: 'event', l: 'When a key is pressed', i: 'keyboard', f: [line('key', 'Key', 'Any key, or Ctrl K'), elem('In', 'el', { ph: 'Anywhere' }), pick('op', 'Only if', [['any', 'Always'], ['empty', 'The field is empty'], ['start', 'The cursor is at the start'], ['end', 'The cursor is at the end']], { when: (p) => !!p.el })], gives: [['text', 'The key'], ['tag', 'Its tag'], ['left', 'Text before the cursor'], ['right', 'Text after the cursor']], say: 'Runs when someone presses a key, such as N or Ctrl K. Choose a field to catch keys pressed while typing in it.' },
  seen: { g: 'event', l: 'When it scrolls into view', i: 'scan-eye', f: [elem(), pick('op', '', [['once', 'First time only'], ['each', 'Every time']])], out: [['out', 'Next']], say: 'Runs when scrolling brings an element onto the screen.' },
  scrolled: { g: 'event', l: 'When the page scrolls', i: 'scroll-text', gives: [['percent', 'How far, 0 to 100']], say: 'Runs while someone scrolls, and says how far down they are.' },
  swipe: { g: 'event', l: 'When swiped', i: 'hand', f: [elem()], out: [['left', 'Left'], ['right', 'Right'], ['up', 'Up'], ['down', 'Down']], say: 'Runs when someone swipes across an element on a phone.' },
  sorted: { g: 'event', l: 'When dragged into place', i: 'grip-vertical', f: [elem('What moves'), elem('Handle', 'el2', { ph: 'All of it' })], gives: [['tag', 'Its tag'], ['before', 'Tag of the one after it'], ['place', 'Its new place']], say: 'Lets people drag things in a list into a new order. Runs when they let go. The arrow keys work on the handle too.' },
  every: { g: 'event', l: 'Every few seconds', i: 'timer', f: [line('n', 'Seconds', '1', '1'), val('on', 'Only while', '', { ph: 'Always' })], gives: [['count', 'Times so far']], say: 'Runs again and again on a timer.' },
  away: { g: 'event', l: 'When they leave or come back', i: 'door-open', out: [['out', 'They leave'], ['back', 'They come back']], say: 'Runs when someone closes the page or goes to another tab, and when they come back. Good for pausing or saving. There’s no time to wait or ask anything as it closes.' },
  changed: { g: 'event', l: 'When a value changes', i: 'activity', f: [which()], gives: [['value', 'New value']], say: 'Runs whenever one of your values becomes something new.' },
  hears: { g: 'event', l: 'When a message arrives', i: 'radio', f: [pick('op', 'From', [['live', 'A live address'], ['socket', 'A two-way connection'], ['page', 'My other open tabs'], ['room', 'Everyone on my site']]), val('url', 'Address', '', { ph: 'https://', need: 'an address', ...on('live', 'socket') }), val('name', 'Channel', 'main', { need: 'a channel name', ...on('page', 'room') }), line('path', 'Keep only', 'items.name', '', on('live', 'socket'))], out: [['out', 'It arrives'], ['open', 'Connected'], ['lost', 'Connection lost']], gives: [['out', 'The message']], say: 'Runs each time something is sent to the page, and joins again by itself if the connection drops. Everyone on my site needs Supabase, and any visitor can listen and send, so keep private things out of it.' },
  signed: { g: 'event', l: 'When someone signs in', i: 'user-check', out: [['out', 'They’re signed in'], ['no', 'They aren’t']], gives: [['name', 'Their name'], ['email', 'Their email'], ['id', 'Their id']], say: 'Runs a moment after the page opens, and again when someone signs in or out while it’s open.' },
  named: { g: 'event', l: 'When told to', i: 'megaphone', f: [line('name', 'Name', 'show question', '', { need: 'a name' })], say: 'Runs when a Tell step uses the same name. Good for steps you need in several places.' },

  if: { g: 'flow', l: 'If', i: 'git-fork', f: test, out: [['yes', 'Yes'], ['no', 'No']], say: 'Asks a yes or no question, then goes one way or the other.' },
  switch: { g: 'flow', l: 'Pick a way', i: 'split', f: [val('v', 'This', '', { need: 'something to look at' }), { k: 'cases', l: 'Could be', t: 'cases', d: 'red, blue' }], say: 'Looks at something and goes a different way for each thing it could be.' },
  ask: { g: 'flow', l: 'Ask yes or no', i: 'message-circle-question-mark', f: [val('v', 'Question', '', { ph: 'Delete this?', need: 'a question' }), line('yes', 'Yes button', 'Yes', 'Yes'), line('no', 'No button', 'No', 'No')], out: [['yes', 'They said yes'], ['no', 'They said no']], say: 'Shows a small box with a question and waits for the answer.' },
  repeat: { g: 'flow', l: 'Repeat', i: 'repeat', f: [val('n', 'Times', '3')], out: [['each', 'Each time'], ['done', 'Then']], gives: [['count', 'Which time']], say: 'Does the same steps a number of times.' },
  each: { g: 'flow', l: 'For each in a list', i: 'list-ordered', f: [val('v', 'List', '', { need: 'a list' })], out: [['each', 'Each one'], ['done', 'Then']], gives: [['item', 'The item'], ['count', 'Its number']], say: 'Goes through a list and does the same steps for every item.' },
  break: { g: 'flow', l: 'Stop repeating', i: 'octagon-x', out: [], say: 'Leaves the repeat it is inside early, and carries on after it.' },
  turns: { g: 'flow', l: 'Take turns', i: 'route', f: [pick('n', 'Ways', [['2', 'Two'], ['3', 'Three'], ['4', 'Four']])], say: 'Goes the first way, then the second, then back to the first.' },
  once: { g: 'flow', l: 'Only once', i: 'repeat-1', say: 'Lets things through the first time, and stops them after that.' },
  wait: { g: 'flow', l: 'Wait', i: 'hourglass', f: [val('n', 'Seconds', '1')], say: 'Pauses for a moment before the next step.' },
  settle: { g: 'flow', l: 'Wait for a pause', i: 'circle-pause', f: [val('n', 'Seconds', '0.4')], say: 'Waits until things stop happening. Put it after typing, so a search runs once and not on every letter.' },
  call: { g: 'flow', l: 'Tell', i: 'megaphone', f: [{ k: 'name', l: 'Name', t: 'told', d: '' }], say: 'Starts every When told to step with this name, then carries on.' },

  set: { g: 'action', l: 'Change a value', i: 'variable', f: [which(), pick('op', 'How', [['set', 'Set to'], ['add', 'Add number'], ['sub', 'Take away number'], ['append', 'Put on the end'], ['pop', 'Remove the last one'], ['drop', 'Remove from list'], ['put', 'Replace list item'], ['cut', 'Remove list item'], ['flip', 'Switch yes and no'], ['reset', 'Back to the start']]), val('n', 'Item no.', '1', on('put', 'cut')), val('v', (p) => (p.op === 'set' ? 'To' : p.op === 'put' ? 'With' : 'This'), '', off('pop', 'flip', 'reset', 'cut'))], say: 'Changes something the page remembers, like a score or a basket.' },
  text: { g: 'action', l: 'Change the text', i: 'type', f: [elem(), val('v', 'To', '', { ph: 'Score: {score}' })], say: 'Writes new words into a text, button or field.' },
  show: { g: 'action', l: 'Show or hide', i: 'eye', f: [elem(), pick('op', '', [['show', 'Show'], ['hide', 'Hide'], ['flip', 'Switch']])], say: 'Makes an element appear or disappear.' },
  message: { g: 'action', l: 'Show a message', i: 'message-square-text', f: [val('v', 'Message', '', { ph: 'Added to your basket', need: 'a message' })], say: 'Shows a small note at the bottom of the screen for a few seconds.' },
  look: { g: 'action', l: 'Move, size or fade', i: 'move', f: [elem(), pick('op', '', [['x', 'Move across'], ['y', 'Move down'], ['size', 'Size'], ['turn', 'Turn'], ['fade', 'See-through'], ['w', 'Width'], ['wp', 'Width, in %'], ['h', 'Height']]), val('v', (p) => ({ size: 'To, in %', wp: 'To, in %', fade: 'To, in %', turn: 'Degrees' }[p.op] || 'Pixels'), '', { ph: '100' }), line('s', 'Seconds', '0.3', '0.3')], say: 'Moves, turns, resizes or fades an element smoothly.' },
  colour: { g: 'action', l: 'Change a colour', i: 'palette', f: [elem(), pick('op', 'Part', [['fill', 'Background'], ['text', 'Text'], ['edge', 'Border']]), { k: 'v', l: 'Colour', t: 'color', d: 'var(--accent)' }], say: 'Gives an element a new background, text or border colour.' },
  move: { g: 'action', l: 'Animate', i: 'sparkles', f: [elem(), pick('op', '', [['shake', 'Shake'], ['pop', 'Pop'], ['flash', 'Flash'], ['spin', 'Spin'], ['drop', 'Drop in'], ['own', 'Its click animation']])], say: 'Plays a quick animation, like a shake for a wrong answer.' },
  picture: { g: 'action', l: 'Change the picture', i: 'image', f: [elem('Image'), val('v', 'To', '', { ph: 'Choose or type', file: 'images', need: 'a picture' }), val('b', 'If it won’t load', '', { ph: 'Nothing else', file: 'images' })], say: 'Swaps an image for another one. If you give it a second one, that shows when the first won’t load, and your own picture comes back if neither will.' },
  link: { g: 'action', l: 'Change a link', i: 'link', f: [elem('Link'), val('v', 'Goes to', '', { ph: 'https://', need: 'an address' })], say: 'Points a link or link button at another address.' },
  media: { g: 'action', l: 'Play or pause', i: 'circle-play', f: [elem('Video or audio'), pick('op', '', [['flip', 'Switch'], ['play', 'Play'], ['pause', 'Pause'], ['again', 'Play from the start']])], say: 'Plays or pauses a video or sound on the page.' },
  sound: { g: 'action', l: 'Play a sound', i: 'volume-2', f: [pick('op', '', [['good', 'Good'], ['bad', 'Bad'], ['win', 'Win'], ['tick', 'Tick'], ['own', 'My own file']]), val('v', 'File', '', { file: 'other', need: 'a sound file', ...on('own') })], say: 'Plays a short sound. Four are built in, or use your own.' },
  make: { g: 'action', l: 'Add a copy', i: 'copy-plus', f: [elem('Copy this'), val('item', '{item}', '', { ph: 'Goes where it says {item}' }), val('tag', 'Tag', '', { ph: 'To tell them apart' })], say: 'Adds another copy of an element, like a new row in a list. Text such as {name} inside it gets filled in. The original stays hidden.' },
  empty: { g: 'action', l: 'Remove', i: 'trash-2', f: [elem(), pick('op', '', [['all', 'All its copies'], ['last', 'The last copy'], ['it', 'The element itself']])], say: 'Takes copies off the page, or the element itself.' },
  onecopy: { g: 'action', l: 'Work on one copy', i: 'copy-check', f: [elem('Copy of'), val('tag', 'With the tag', '', { need: 'a tag' })], out: [['out', 'Found it'], ['none', 'No such copy']], say: 'Finds the copy with this tag. The steps after it change that copy and nothing else.' },
  class: { g: 'action', l: 'Change a class', i: 'tag', f: [elem(), pick('op', '', [['on', 'Add'], ['off', 'Remove'], ['flip', 'Switch'], ['only', 'Add, and take it off the others']]), val('v', 'Class', 'is-active', { need: 'a class' })], say: 'Turns a CSS style on or off. Good for an active tab or button.' },
  able: { g: 'action', l: 'Lock or unlock', i: 'lock', f: [elem('Button or field'), pick('op', '', [['off', 'Lock'], ['on', 'Unlock']])], say: 'Stops a button or field from being used, or lets it be used again. A group locks everything inside.' },
  focus: { g: 'action', l: 'Put the cursor in', i: 'text-cursor', f: [elem('Field'), pick('op', '', [['keep', 'Keep its text'], ['clear', 'Empty it first']]), val('at', 'After letter', '', { ph: 'The last one', ...on('keep') })], say: 'Puts the typing cursor in a field, so people can start typing.' },
  openfile: { g: 'action', l: 'Open a file', i: 'folder-open', out: [['out', 'They chose one'], ['none', 'They didn’t']], gives: [['out', 'What’s in it'], ['name', 'File name']], say: 'Asks for a text file from the visitor’s device and reads it. It never leaves the page. Put it soon after a click, or the browser may block it.' },
  copytext: { g: 'action', l: 'Copy to the clipboard', i: 'clipboard-copy', f: [val('v', 'Text')], say: 'Copies some text, ready to paste somewhere else.' },
  savefile: { g: 'action', l: 'Save a file', i: 'file-down', f: [val('name', 'File name', 'notes.txt'), val('v', 'What’s in it')], say: 'Downloads some text as a file on the visitor’s device.' },
  scroll: { g: 'action', l: 'Scroll to', i: 'arrow-down', f: [elem()], say: 'Scrolls the page to an element.' },
  toscreen: { g: 'action', l: 'Go to screen', i: 'app-window', f: [{ k: 'to', l: 'Screen', t: 'screen', d: '' }], say: 'Shows everything on one of this page’s screens and hides what is only on the others. Things on no screen stay as they are.' },
  go: { g: 'action', l: 'Go to', i: 'external-link', f: [{ k: 'to', l: 'Page', t: 'page', d: 'again' }, val('url', 'Address', '', { ph: 'https://', need: 'an address', when: (p) => p.to === 'url' }), pick('where', 'Open in', [['same', 'This tab'], ['tab', 'A new tab'], ['window', 'A small window']], { when: (p) => p.to !== 'again' }), val('w', 'Width', '520', { when: small }), val('h', 'Height', '400', { when: small })], out: [], say: 'Opens another page or web address, or starts this page again. For a new tab or window, put it soon after a click, or the browser may block it.' },
  fetch: { g: 'action', l: 'Use a web address', i: 'globe', f: [pick('op', '', [['get', 'Get from it'], ['send', 'Send to it'], ['put', 'Replace what’s there'], ['delete', 'Delete what’s there']]), val('url', 'Address', '', { ph: 'https://', need: 'an address' }), val('v', 'What to send', '', on('send', 'put')), line('path', 'Keep only', 'items.name')], out: [['out', 'It worked'], ['failed', 'It didn’t']], gives: [['out', 'What came back'], ['status', 'Status, such as 404']], say: 'Gets information from another website or service, or sends some to it.' },
  tellout: { g: 'action', l: 'Send a message', i: 'send', f: [pick('op', 'To', [['socket', 'A two-way connection'], ['page', 'My other open tabs'], ['room', 'Everyone on my site']]), val('url', 'Address', '', { ph: 'wss://', need: 'an address', ...on('socket') }), val('name', 'Channel', 'main', { need: 'a channel name', ...off('socket') }), val('v', 'Message')], out: TRIED, say: 'Sends something to every “When a message arrives” step on the same address or channel, but not back to this page. For a live address, send with Use a web address.' },
  log: { g: 'action', l: 'Note to myself', i: 'terminal', f: [val('v', 'Say', '', { ph: 'score is {score}' })], say: 'Writes a line in the browser console (F12). Visitors don’t see it, so it’s handy for finding mistakes.' },

  value: { g: 'value', l: 'A value', i: 'variable', f: [which()], gives: [['out', 'Value']], say: 'Hands on one of your values.' },
  words: { g: 'value', l: 'Text or number', i: 'text-initial', f: [val('v', '', '', { ph: 'You rolled {this}' }), val('x', '{this}')], gives: [['out', 'Result']], say: 'Some text or a number, with your values mixed in. Write {score}, or {price as money} to make it look nice.' },
  field: { g: 'value', l: 'What’s in a field', i: 'text-cursor-input', f: [elem('Field')], gives: [['out', 'Text']], say: 'Reads what someone typed, ticked or chose.' },
  math: { g: 'value', l: 'Maths', i: 'calculator', f: [val('a', '', '0'), pick('op', '', [['add', 'plus'], ['sub', 'minus'], ['mul', 'times'], ['div', 'divided by'], ['mod', 'remainder of dividing by'], ['pow', 'to the power of'], ['pct', 'percent of'], ['min', 'or, if smaller'], ['max', 'or, if bigger'], ['round', 'rounded'], ['down', 'rounded down'], ['up', 'rounded up'], ['abs', 'without its minus'], ['sqrt', 'square root']]), val('b', '', '1', off('round', 'down', 'up', 'abs', 'sqrt'))], gives: [['out', 'Result']], say: 'Adds, takes away, multiplies, divides or rounds.' },
  limit: { g: 'value', l: 'Keep between', i: 'ruler', f: [val('v', 'Number'), val('a', 'Lowest', '0'), val('b', 'Highest', '100')], gives: [['out', 'Result']], say: 'Stops a number going too low or too high.' },
  random: { g: 'value', l: 'Random number', i: 'dices', f: [val('a', 'From', '1'), val('b', 'To', '10')], gives: [['out', 'Number']], say: 'A surprise number, new each time it’s read. Put it in a value to keep it.' },
  test: { g: 'value', l: 'Compare', i: 'equal', f: test, gives: [['out', 'Yes or no']], say: 'Compares two things and answers yes or no.' },
  both: { g: 'value', l: 'And, or, not', i: 'binary', f: [val('a', 'This'), pick('op', '', [['and', 'and'], ['or', 'or'], ['not', 'is not true']]), val('b', 'That', '', off('not'))], gives: [['out', 'Yes or no']], say: 'Joins two yes or no answers into one.' },
  choose: { g: 'value', l: 'One or the other', i: 'toggle-right', f: [val('a', 'If this is yes'), val('b', 'Use', ''), val('c', 'If not, use', '')], gives: [['out', 'Result']], say: 'Picks between two things, depending on a yes or no.' },
  change: { g: 'value', l: 'Change words', i: 'case-sensitive', f: [val('v', 'Text'), pick('op', '', [['upper', 'IN CAPITALS'], ['lower', 'in small letters'], ['title', 'With A Capital Each'], ['trim', 'without extra spaces'], ['length', 'how many letters'], ['reverse', 'backwards'], ['letter', 'letter number'], ['first', 'first letters'], ['last', 'last letters'], ['swap', 'swapping'], ['split', 'split into a list at']]), val('n', '', '1', on('letter', 'first', 'last', 'split', 'swap')), val('m', 'For', '', on('swap'))], gives: [['out', 'Result']], say: 'Changes, cuts up or counts some text.' },
  format: { g: 'value', l: 'Tidy a number', i: 'badge-dollar-sign', f: [val('v', 'Number'), pick('op', '', [['money', 'as money'], ['commas', 'with commas'], ['fixed', 'with decimals'], ['percent', 'as a percentage'], ['clock', 'as minutes and seconds'], ['zeros', 'with zeros in front']]), val('n', (p) => ({ money: 'Sign', fixed: 'How many', zeros: 'Digits' }[p.op] || ''), '', { ph: 'Automatic', ...on('money', 'fixed', 'zeros') })], gives: [['out', 'Result']], say: 'Makes a number nice to read, like $1,250.00 or 2:05.' },
  list: { g: 'value', l: 'From a list', i: 'list', f: [val('v', 'List', '', { ph: '{words} or red, blue', need: 'a list' }), pick('op', '', [['item', 'item number'], ['random', 'a random one'], ['count', 'how many'], ['place', 'place of'], ['find', 'only ones containing'], ['sum', 'added up'], ['big', 'the biggest'], ['small', 'the smallest'], ['sort', 'in order'], ['back', 'back to front'], ['unique', 'without repeats'], ['shuffle', 'shuffled'], ['join', 'joined with']]), val('n', '', '1', on('item', 'place', 'join', 'find'))], gives: [['out', 'Result']], say: 'Takes one thing out of a list, or counts, sorts, searches or adds it up.' },
  time: { g: 'value', l: 'Date and time', i: 'clock', f: [pick('op', '', [['day', 'Day number'], ['date', 'Today’s date'], ['weekday', 'Weekday'], ['month', 'Month'], ['year', 'Year'], ['hour', 'Hour'], ['minute', 'Minute'], ['seconds', 'Seconds, always counting'], ['until', 'Days until']]), val('v', 'Date', '', { ph: '2027-06-01', ...on('until') })], gives: [['out', 'Result']], say: 'The date or time right now. Day number goes up by one each day, for daily puzzles.' },
  about: { g: 'value', l: 'About an element', i: 'scan', f: [elem(), pick('op', '', [['shown', 'is it showing'], ['count', 'how many things inside'], ['w', 'its width'], ['h', 'its height'], ['x', 'distance from the left'], ['y', 'distance from the top'], ['class', 'does it have the class']]), val('v', 'Class', 'is-active', on('class'))], gives: [['out', 'Result']], say: 'Finds out an element’s size or place, or whether it’s showing.' },
  screen: { g: 'value', l: 'Screen and mouse', i: 'monitor-smartphone', f: [pick('op', '', [['phone', 'is it a phone'], ['dark', 'is it in dark mode'], ['w', 'screen width'], ['h', 'screen height'], ['mx', 'mouse, from the left'], ['my', 'mouse, from the top'], ['lang', 'their language']])], gives: [['out', 'Result']], say: 'Tells you about the visitor’s screen and mouse.' },
  address: { g: 'value', l: 'From the address', i: 'link', f: [line('name', 'Name', 'name')], gives: [['out', 'Text']], say: 'Reads the end of the web address. With ?name=Sam, asking for name gives Sam.' },

  addrow: { g: 'table', l: 'Add a row', i: 'list-plus', takes: true, out: NEXT, f: [table(), pick('op', 'Where', [['end', 'At the end'], ['start', 'At the start'], ['after', 'After row'], ['before', 'Before row']])], gives: [['id', 'Its id']], say: 'Puts a new row in a table, such as a new note. It gets an id of its own, so you can find it again.' },
  setrow: { g: 'table', l: 'Change a row', i: 'pencil-line', takes: true, out: NEXT, f: [table(), ...whichRow(), column(), pick('op', 'How', [['set', 'Set to'], ['add', 'Add number'], ['sub', 'Take away number'], ['append', 'Put on the end'], ['flip', 'Switch yes and no']]), val('v', 'This', '', off('flip'))], say: 'Changes one thing in one row, such as ticking off a to-do.' },
  moverow: { g: 'table', l: 'Move a row', i: 'arrow-up-down', takes: true, out: NEXT, f: [table(), val('id', 'Row id', '', { need: 'a row id' }), pick('op', 'To', [['before', 'Before row'], ['after', 'After row'], ['up', 'One up'], ['down', 'One down'], ['start', 'The start'], ['end', 'The end']]), val('to', 'Row id', '', on('before', 'after'))], say: 'Puts a row somewhere else in its table. Join it to “When dragged into place”.' },
  cutrow: { g: 'table', l: 'Remove rows', i: 'list-x', takes: true, out: NEXT, f: [table(), column('Where'), val('v', 'Is')], say: 'Takes out every row that matches, such as all the to-dos on one page.' },
  rows: { g: 'table', l: 'Find rows', i: 'table-2', takes: false, out: [], f: [table(), column('Where', 'col', { any: 'Any column', none: 'All rows', d: '' }), pick('op', '', [['is', 'is'], ['not', 'is not'], ['has', 'contains'], ['yes', 'is yes'], ['no', 'is no'], ['more', 'is more than'], ['less', 'is less than'], ['least', 'is at least'], ['most', 'is at most'], ['starts', 'starts with'], ['oneof', 'is one of'], ['empty', 'is empty'], ['full', 'is not empty']], { when: (p) => !!p.col }), val('v', 'This', '', { when: (p) => !!p.col && !['yes', 'no', 'empty', 'full'].includes(p.op) }), column('In order of', 'by', { none: 'As they are', d: '' })], gives: [['out', 'Rows'], ['count', 'How many'], ['first', 'Id of the first']], say: 'Finds the rows that match, to show or count them. Join Rows to “For each in a list”.' },
  cell: { g: 'table', l: 'From a row', i: 'table-properties', takes: false, out: [], f: [table(), ...whichRow(), column(), val('among', 'Only among', '', { ph: 'Every row' })], gives: [['out', 'What’s there'], ['next', 'Id of the row after'], ['prev', 'Id of the row before'], ['place', 'Its place']], say: 'Reads one thing from one row, such as a note’s title.' },

  typing: { g: 'game', l: 'Type a guess', i: 'keyboard', f: [which('Keep it in'), val('n', 'Letters', '5'), val('key', 'Key', '', { ph: 'The one just pressed' })], out: [['typed', 'After each letter'], ['sent', 'Enter, all filled'], ['short', 'Enter, too short']], say: 'Collects letters as someone types, and handles Enter and Delete.' },
  fill: { g: 'game', l: 'Fill tiles', i: 'grid-3x3', f: [elem('Row, board or group'), val('v', 'With', '', { ph: '{guess}' }), val('row', 'Row', '1')], say: 'Puts one letter in each tile, or one list item in each.' },
  check: { g: 'game', l: 'Check a guess', i: 'spell-check', f: [val('a', 'Guess', '{guess}'), val('b', 'Answer', '{answer}'), elem('Board'), val('row', 'Row', '1'), elem('Letter buttons', 'keys', { ph: 'None' }), { k: 'right', l: 'Right place', t: 'color', d: '#2f8f5b' }, { k: 'near', l: 'Wrong place', t: 'color', d: '#b98900' }, { k: 'miss', l: 'Not in it', t: 'color', d: '#5b6067' }], out: [['right', 'Right'], ['wrong', 'Wrong']], gives: [['count', 'Letters in place']], say: 'Colours each letter of a guess and says if the word is right.' },
  steer: { g: 'game', l: 'Move with arrow keys', i: 'gamepad-2', f: [elem(), val('n', 'Speed', '300'), pick('op', '', [['both', 'All four ways'], ['x', 'Left and right'], ['y', 'Up and down']])], say: 'Lets people move an element with the arrow keys. It stays inside the box it’s in.' },
  touching: { g: 'game', l: 'Are they touching', i: 'square-stack', f: [elem('This'), elem('That', 'el2')], gives: [['out', 'Yes or no']], say: 'Answers yes when two elements overlap, like a player and a coin.' },
  confetti: { g: 'game', l: 'Confetti', i: 'party-popper', say: 'Throws confetti over the page.' },

  getrows: { g: 'data', l: 'Get rows from the database', i: 'database', takes: true, f: [dbTable(), dbCol('Where', 'col', 'Any row', { id: true }), val('v', 'is', '', { when: (p) => !!p.col }), pick('whose', 'Whose', [['all', 'Everyone’s'], ['mine', 'Only their own']], { when: () => SITE().auth }), dbCol('Sort by', 'sort', 'When it was added'), pick('order', '', [['down', 'Newest or highest first'], ['up', 'Oldest or lowest first']]), val('n', 'At most', '20')], out: TRIED, gives: [['out', 'The rows'], ['first', 'The first row'], ['count', 'How many'], WRONG], say: 'Reads rows from one of your database tables, up to 100 at a time. Put them in a table value to show them. Who may read them is set under Data.' },
  saverow: { g: 'data', l: 'Save to the database', i: 'database-zap', takes: true, f: [dbTable(), pick('op', '', [['add', 'Add a new row'], ['change', 'Change a row']]), val('id', 'Row id', '', { need: 'to know which row', ...on('change') })], out: TRIED, gives: [['id', 'Its id'], WRONG], say: 'Adds a row to one of your database tables, or changes one. When changing, a box you leave empty stays as it was. Who may do it is set under Data.' },
  deleterow: { g: 'data', l: 'Delete from the database', i: 'trash-2', takes: true, f: [dbTable(), val('id', 'Row id', '', { need: 'to know which row' })], out: TRIED, gives: [WRONG], say: 'Deletes one row for good. Who may do it is set under Data.' },
  me: { g: 'data', l: 'Who’s signed in', i: 'circle-user', out: [], gives: [['in', 'Yes or no'], ['name', 'Their name'], ['email', 'Their email'], ['id', 'Their id']], say: 'The person using the page. It’s no until the page has checked, so use When someone signs in to start things. Hiding something with it doesn’t protect it: that’s what the rules under Data are for.' },
  signin: { g: 'data', l: 'Sign in', i: 'log-in', takes: true, f: [pick('op', 'How', [['with', 'With a service'], ['password', 'With a password'], ['link', 'Email them a link'], ['up', 'Make an account']]), { k: 'who', l: 'Service', t: 'way', d: '', ...on('with') }, val('email', 'Email', '', { need: 'an email address', ...off('with') }), val('password', 'Password', '', { need: 'a password', ...on('password', 'up') })], out: [['out', 'They’re signed in'], ['mail', 'Check their email'], ['failed', 'It didn’t work']], gives: [WRONG], say: 'Signs someone in. A service such as Google takes them away and brings them back to this page, so When someone signs in runs next.' },
  signout: { g: 'data', l: 'Sign out', i: 'log-out', takes: true, out: [], say: 'Signs them out and starts the page again.' },
  note: { g: 'note', l: 'Comment', i: 'message-square', note: true, takes: false, out: [], say: 'A note to yourself, to leave beside your steps. It does nothing, and visitors never see it.' },
  code: { g: 'own', l: 'Custom code', i: 'braces', say: 'Write your own step in JavaScript. When you’re done it folds up, with a dot for each input and output in your code.' },
  own: { g: 'own', l: 'Your step', i: 'package', hide: true, say: 'A step you made out of other steps.' },
};
for (const d of Object.values(NODES)) { d.f ??= []; d.takes ??= ['flow', 'action', 'own'].includes(d.g) || (d.g === 'game' && !d.gives?.some((g) => g[0] === 'out')); d.out ??= d.g === 'value' || !d.takes && d.g === 'game' ? [] : NEXT; d.gives ??= []; }
export const KINDS = [['text', 'Text'], ['number', 'Number'], ['yesno', 'Yes or no'], ['list', 'List'], ['table', 'Table']];
// add-a-row steps follow the columns of their table
export const syncColumns = (l) => l.nodes.forEach((n) => { if (n.t !== 'addrow') return; const v = l.vars.find((x) => x.id === n.p.var); if (v?.cols && JSON.stringify(n.p.cols) !== JSON.stringify(v.cols)) n.p.cols = [...v.cols]; });
export const defaults = (t) => Object.fromEntries(NODES[t].f.map((f) => [f.k, f.d]));

// words name their own exit; signs such as # and > go by their number
export const portKey = (kind, name) => `${kind}_${/[\p{L}\p{N}]/u.test(name) ? String(name).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '_') : [...String(name)].map((c) => c.codePointAt(0)).join('_')}`;
export const cases = (p) => [...new Map(String(p.cases ?? '').split(',').map((x) => x.trim()).filter(Boolean).slice(0, 20).map((x) => [portKey('is', x), x]))];
// most steps always look the same, but some depend on what's in them
export const extras = (n) => (MORE[n.t] ? Math.min(40, Math.max(0, Math.floor(Number(n.p.more)) || 0)) : 0);
const keyAt = (k, i) => (i > 1 ? `${k}_${i}` : k);
// one of the several things a step does, as if it were the only one
const partAt = (n, i) => (i < 2 ? n.p : { ...n.p, ...Object.fromEntries(MORE[n.t].map((k) => [k, n.p[keyAt(k, i)] ?? NODES[n.t].f.find((f) => f.k === k)?.d])) });
export const parts = (n) => Array.from({ length: extras(n) + 1 }, (_, i) => partAt(n, i + 1));
export function addMore(n) { const i = extras(n) + 2, last = partAt(n, i - 1); for (const k of MORE[n.t]) n.p[keyAt(k, i)] = k === 'op' ? last.op : NODES[n.t].f.find((f) => f.k === k).d; n.p.more = i - 1; }
export function dropMore(l, n, i) {
  const end = extras(n) + 1; if (end < 2) return; const all = MORE[n.t].flatMap((k) => [k]), at = (k, j) => l.wires.filter((w) => w.to === n.id && w.into === keyAt(k, j));
  for (const k of all) { const cut = new Set(at(k, i)); l.wires = l.wires.filter((w) => !cut.has(w)); }
  for (let j = i; j <= end; j++) for (const k of all) for (const as of ['', PART]) { const to = keyAt(k, j) + as, from = keyAt(k, j + 1) + as; if (j < end && from in n.p) n.p[to] = n.p[from]; else delete n.p[to]; }
  for (let j = i + 1; j <= end; j++) for (const k of all) at(k, j).forEach((w) => { w.into = keyAt(k, j - 1); });
  if (end > 2) n.p.more = end - 2; else { delete n.p.more; delete n.p.all; }
}
export function shape(n) {
  const d = NODES[n.t]; if (!d) return d;
  const k = extras(n); if (k) {
    const mine = d.f.filter((f) => MORE[n.t].includes(f.k)), one = (i) => mine.map((f) => ({ ...f, k: keyAt(f.k, i), of: i, ...(typeof f.l === 'function' ? { l: () => f.l(partAt(n, i)) } : {}), ...(f.when ? { when: (p) => f.when(partAt({ t: n.t, p }, i)) } : {}) }));
    return { ...d, f: [...(CHECK === MORE[n.t] ? [pick('all', 'Needs', [['all', 'All of these'], ['any', 'Any of these']])] : []), ...d.f.filter((f) => !mine.includes(f)), ...Array.from({ length: k + 1 }, (_, i) => one(i + 1)).flat()] };
  }
  if (n.t === 'switch') return { ...d, out: [...cases(n.p), ['else', 'Anything else']] };
  // a new row has a box for each column of its table
  if (n.t === 'saverow') return { ...d, f: [...d.f, ...fieldsOf(n.p.table).map((f) => val(`f_${f.name}`, f.name.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase())))] };
  if (n.t === 'addrow') return { ...d, f: [d.f[0], ...(n.p.cols || []).map((c) => val(`c_${c}`, c)), d.f[1], val('at', 'Row id', '', on('after', 'before'))] };
  if (n.t === 'go' && n.p.to !== 'again' && ['tab', 'window'].includes(n.p.where)) return { ...d, out: NEXT }; // this page stays open, so more can follow
  if (n.t === 'turns') return { ...d, out: ['First', 'Second', 'Third', 'Fourth'].slice(0, Number(n.p.n) || 2).map((l, i) => [`t${i}`, l]) };
  if (n.t === 'own') { const s = n.p.shape; return s ? { ...d, own: true, l: s.l, takes: s.takes, event: s.event, f: s.f.map((x) => (x.t === 'el' ? elem(x.l, x.k) : x.t === 'var' ? { ...which(x.l), k: x.k, ...(x.kind ? { kind: x.kind } : {}) } : val(x.k, x.l, x.d))), out: s.out, gives: s.gives } : d; }
  if (n.t === 'code') { const s = n.p.shape; if (!s) return { ...d, out: NEXT }; return { ...d, l: s.l || d.l, f: s.ins.map((x) => (x.el ? { ...elem(x.l, `in_${x.n}`), code: x.n } : { ...val(`in_${x.n}`, x.l, '', { ph: x.ph }), code: x.n })), out: s.outs, gives: s.gives.map(([k, l]) => [`v_${k}`, l]) }; }
  return d;
}
export const visible = (n) => shape(n).f.filter((f) => !f.when || f.when(n.p));

// swap what a graph points at, for copied pages
export function retarget(logic, ids) {
  (logic?.nodes || []).forEach((n) => shape(n)?.f.forEach((f) => { if (f.t === 'el' && ids[n.p[f.k]]) n.p[f.k] = ids[n.p[f.k]]; }));
  return logic;
}
// when one dot leads to several steps they run in the order of their lines. Older projects went by height instead, so theirs are put in that order
export function inOrder(wires, logic) { if (logic.order) return wires; const at = new Map(logic.nodes.map((n) => [n.id, n.y])); return wires.sort((a, b) => at.get(a.to) - at.get(b.to)); }
// the other sites that steps talk to, so a published page is allowed to reach them. An address that's only known while the page runs could be any
export function hostsOf(pr) {
  const out = new Set();
  for (const p of pr.pages) {
    if (!p.logic?.nodes?.length) continue; const l = expand(p.logic, pr.steps), start = new Map(l.vars.map((v) => [low(v.name), v.value])), fed = new Set(l.wires.map((w) => `${w.to} ${w.into}`));
    for (const n of l.nodes) {
      const live = ['hears', 'tellout'].includes(n.t); if (!live && n.t !== 'fetch') continue; if (live && !visible(n).some((f) => f.k === 'url')) continue; const sock = live && (n.t === 'tellout' || n.p.op === 'socket');
      const said = String(n.p.url ?? '').trim(), full = fed.has(`${n.id} url`) ? '{}' : said.replace(/^\{([^{}]+)\}/, (all, k) => String(start.get(low(k)) || all)); if (!full) continue;
      const m = /^(https?|wss?):\/\/([\w.-]+(?::\d+)?)(?=[/?#]|$)/i.exec(full); if (m) { const safe = /^(https|wss)$/i.test(m[1]); out.add(`${sock ? (safe ? 'wss' : 'ws') : safe ? 'https' : 'http'}://${m[2].toLowerCase()}`); } else if (/\{/.test(full)) out.add(sock ? 'wss:' : 'https:');
    }
  }
  return [...out];
}
// element ids become classes, pages become addresses, and unfinished parts are left out
export function forSite(logic, env) {
  if (!logic?.nodes?.length) return null; logic = expand(logic, env.steps);
  const plugged = new Set(logic.wires.filter((w) => w.into !== 'in').map((w) => `${w.to} ${w.into}`));
  const nodes = logic.nodes.filter((n) => NODES[n.t] && !NODES[n.t].note && !(n.t === 'code' && (!n.p.shape || n.p.err))), at = new Map(nodes.map((n) => [n.id, n]));
  // files that are only named in here still need to go along
  const files = (v) => { if (Array.isArray(v)) return v.map(files); if (typeof v !== 'string' || !v.startsWith('assets/')) return v; env.assets?.add(v); return env.asset ? env.asset(v) : v; };
  const out = nodes.map((n) => ({ id: n.id, t: n.t, p: { ...Object.fromEntries(visible(n).map((f) => {
    const v = n.p[f.k] ?? f.d;
    if (f.t === 'el') { const e = v && env.find(v); return [f.k, e ? `.${e.cls}` : '']; }
    if (f.t === 'screen') { const { show, hide } = screenParts(env.page, v), cls = (l) => l.map((e) => `.${e.cls}`); return [f.k, show.length + hide.length ? { show: cls(show), hide: cls(hide) } : '']; }
    return [f.k, f.t === 'page' && String(v).startsWith('page:') ? env.href(v) : files(v)];
  }).filter(([, v]) => v !== '')), ...Object.fromEntries(visible(n).filter((f) => f.t === 'val' && n.p[f.k + PART] && plugged.has(`${n.id} ${f.k}`)).map((f) => [f.k + PART, n.p[f.k + PART]])), ...(extras(n) ? { more: extras(n) } : {}), ...(n.t === 'switch' ? { cases: cases(n.p) } : {}), ...(n.t === 'addrow' ? { cols: n.p.cols || [] } : {}), ...(['getrows', 'saverow'].includes(n.t) ? { types: Object.fromEntries(fieldsOf(n.p.table).map((f) => [f.name, f.type])), read: SITE().tables.find((t) => t.name === n.p.table)?.access?.read || 'admin' } : {}), ...(n.t === 'code' ? { ins: visible(n).map((f) => [f.k, f.t === 'el' ? 1 : 0]), gives: n.p.shape.gives.map((g) => g[0]) } : {}) } }));
  const has = (n, list, k) => shape(n)[list].some((x) => x[0] === k);
  const wires = logic.wires.filter((w) => at.has(w.from) && at.has(w.to) && (has(at.get(w.from), w.into === 'in' ? 'out' : 'gives', w.port)) && (w.into === 'in' || visible(at.get(w.to)).some((f) => f.k === w.into)));
  inOrder(wires, logic);
  const graph = { vars: logic.vars.map(({ id, name, type, value, keep, cols }) => ({ id, name, type, value: files(value), ...(cols ? { cols } : {}), ...(keep ? { keep } : {}) })), nodes: out, wires: wires.map((w) => [w.from, w.port, w.to, w.into]) };
  // custom steps are written out as they are, each in a wrapper of its own
  const own = nodes.filter((n) => n.t === 'code').map((n) => `  ${JSON.stringify(n.id)}: (go) => {\n${n.p.code.trimEnd()}\nreturn ${n.p.shape.fn};\n  }`);
  graph.js = `WebbyLogic.start(${JSON.stringify(graph)}${own.length ? `, {\n${own.join(',\n')}\n}` : ''});\n`;
  return graph;
}
// how a value can be written, as in {price as money}
export const WAYS = [['money', '$5.00'], ['commas', '1,250'], ['percent', '20%'], ['clock', '2:05'], ['whole', 'Rounded'], ['capitals', 'IN CAPITALS']];
const low = (s) => String(s ?? '').trim().toLowerCase();
const apart = (a, b) => { let row = [...Array(b.length + 1).keys()]; for (let i = 1; i <= a.length; i++) { const was = row; row = [i]; for (let j = 1; j <= b.length; j++) row[j] = Math.min(was[j] + 1, row[j - 1] + 1, was[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1), i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1] ? was[j - 1] : Infinity); } return row[b.length]; };
const closest = (name, all) => all.map((x) => [apart(low(name), low(x)), x]).filter(([d]) => d <= Math.max(1, Math.floor(name.length / 3))).sort((a, b) => a[0] - b[0])[0]?.[1];
// the {names} in a box that aren't values: [what was written, the part that's wrong, the nearest right one]
function unknown(text, names, extra) {
  const out = []; if (typeof text !== 'string') return out;
  for (const [all, inside] of text.matchAll(/\{([^{}]+)\}/g)) {
    if (!/^[\p{L}\p{N}_ .-]{1,60}$/u.test(inside)) continue; // code or JSON
    const m = /^\s*(.+?)(?:\s+as\s+(\w+))?\s*$/i.exec(inside), known = (x) => names.some((q) => low(q) === low(x)) || extra.includes(low(x));
    if (known(inside)) continue; const [, name, way] = m; let base = name; while (!known(base) && base.includes('.')) base = base.slice(0, base.lastIndexOf('.'));
    if (!known(base)) out.push([all, base, closest(base, names)]); else if (way && !WAYS.some(([w]) => w === low(way))) out.push([all, way, closest(way, WAYS.map((w) => w[0])), true]);
  }
  return out;
}
// what's wrong, and where: k is the box it's in, fix puts it right, and soft ones do no harm
export function logicProblems(page, find, pages) {
  const l = page.logic, out = []; if (!l) return out;
  const names = l.vars.map((v) => v.name), inn = new Set(), gone = new Set(), used = new Set(), fed = new Set(), told = new Set(), tells = new Set(), at = new Map(l.nodes.map((n) => [n.id, n]));
  for (const w of l.wires) { if (!at.has(w.from) || !at.has(w.to)) continue; if (w.into === 'in') { inn.add(w.to); gone.add(w.from); } else { used.add(w.from); fed.add(`${w.to} ${w.into}`); } }
  for (const n of l.nodes) { if (n.t === 'named') told.add(low(n.p.name)); if (n.t === 'call') tells.add(low(n.p.name)); }
  for (const n of l.nodes) {
    const d = shape(n); if (!d || d.note) continue; const say = (text, k, x = {}) => out.push({ id: n.id, k, text: `“${d.l}” ${text}`, ...x });
    if (n.t === 'code' && n.p.err) { say(`has a mistake in its code. ${n.p.err}`); continue; }
    const loose = !inn.has(n.id) && !gone.has(n.id) && !used.has(n.id) && !l.wires.some((w) => w.to === n.id);
    if (d.event && !d.takes) { /* starts by itself */ } else if (loose && d.g !== 'event') { say('isn’t joined to anything, so it never runs', '', { soft: true }); continue; }
    if (d.g === 'event') { if (!gone.has(n.id)) say('has nothing after it, so nothing happens', '', { soft: true }); if (n.t === 'named' && low(n.p.name) && !tells.has(low(n.p.name))) say(`is never used. No Tell step says “${n.p.name}”`, '', { soft: true }); }
    else if (d.takes && !inn.has(n.id) && !(n.t === 'code' && used.has(n.id))) say('has nothing leading to it, so it never runs', '', { soft: true });
    else if (!d.takes && !used.has(n.id)) say('works something out, but nothing uses it', '', { soft: true });
    const site = SITE();
    if (['signed', 'me', 'signin', 'signout'].includes(n.t) && !site.auth) { say('needs sign-in, which is off. Turn it on under Data', ''); continue; }
    if (n.t === 'signin' && n.p.op && n.p.op !== 'with' && site.db !== 'supabase') say('can’t use email or passwords here. That needs Supabase, so choose a service', 'op');
    if (['hears', 'tellout'].includes(n.t) && n.p.op === 'room' && site.db !== 'supabase') say('needs Supabase to reach everyone on your site. Choose it under Data', 'op');
    if (site.check && (n.t === 'signin' && n.p.op && n.p.op !== 'with' || n.t === 'saverow' && n.p.op !== 'change' && site.db !== 'supabase')) say(n.t === 'signin' ? 'can’t pass the spam check that’s on under Data. Use a sign-in form instead' : 'only works for people who are signed in, because the spam check is on under Data. For everyone else, use a save form', '', { soft: n.t !== 'signin' });
    for (const f of visible(n)) { const v = n.p[f.k]; if (typeof v === 'string' && v.length > 11 && (findSecret(v) || likelyKeys(/key|token|secret|password/i.test(f.k + (typeof f.l === 'string' ? f.l : '')) ? `key="${v}"` : v, site.okay).length)) say('has what looks like a secret key. Everyone who visits could read it, so keep it under Data > Services', f.k); }
    for (const f of visible(n)) {
      const v = n.p[f.k] ?? f.d, plugged = fed.has(`${n.id} ${f.k}`);
      if (plugged) { for (const [all, wrong, near] of unknown(n.p[f.k + PART], names, ['this'])) say(`uses ${all}, but there’s no value called “${wrong}”`, f.k, near ? { fix: near, put: n.p[f.k + PART].replace(all, () => all.replace(wrong, () => near)), in: f.k + PART } : {}); continue; }
      if (f.t === 'el') { if (v ? !find(v) : !f.ph) say(v ? 'points at an element that’s gone' : 'needs an element', f.k); }
      else if (f.t === 'var') { if (!l.vars.some((x) => x.id === v && (!f.kind || x.type === f.kind))) say(`needs ${f.kind ? 'a table' : 'a value'}`, f.k); }
      else if (f.t === 'told') { if (!low(v)) say('needs the name of a “When told to” step', f.k); else if (!told.has(low(v))) { const near = closest(v, l.nodes.filter((x) => x.t === 'named').map((x) => x.p.name).filter(Boolean)); say(`says “${v}”, but no “When told to” step has that name`, f.k, near ? { fix: near, put: near } : {}); } }
      else if (f.t === 'col') { const c = l.vars.find((x) => x.id === n.p.var)?.cols; if (c && v && v !== '*' && v !== 'id' && !c.includes(v)) say(`uses the column “${v}”, which is gone`, f.k); }
      else if (f.t === 'dbtable') { if (!site.db) say('needs a database. Add one under Data', f.k); else if (!site.tables.some((t) => t.name === v)) say(v ? `uses the database table “${v}”, which is gone` : site.tables.length ? 'needs a table' : 'needs a database table. Add one under Data', f.k); }
      else if (f.t === 'dbcol') { if (v && site.tables.some((t) => t.name === n.p.table) && !(f.id && v === 'id') && !fieldsOf(n.p.table).some((x) => x.name === v)) say(`uses the column “${v}”, which is gone`, f.k); }
      else if (f.t === 'way') { if (!site.ways.some((w) => w[0] === v)) say(v ? 'uses a service that’s turned off under Data' : 'needs a service', f.k); }
      else if (f.t === 'screen') { if (!page.screens?.some((s) => s.id === v)) say(v ? 'goes to a screen that’s gone' : 'needs a screen', f.k); }
      else if (f.t === 'page') { if (pages && String(v).startsWith('page:') && !pages.some((p) => `page:${p.id}` === v)) say('goes to a page that’s gone', f.k); }
      else if (f.need && !String(v ?? '').trim()) say(`needs ${f.need}`, f.k);
      if (f.t === 'val') for (const [all, wrong, near, way] of unknown(v, names, n.t === 'words' && f.k === 'v' ? ['this'] : [])) say(way ? `says ${all}, but “${wrong}” isn’t a way to show a value` : `says ${all}, but there’s no value called “${wrong}”`, f.k, near ? { fix: near, put: v.replace(all, () => all.replace(new RegExp(`${wrong.replace(/[.*+?^$()|[\]\\]/g, '\\$&')}(?=[^{}]*\\}$)`), () => near)) } : {});
    }
  }
  return out;
}

// ---- steps left behind when what they were for is deleted
const lonely = (n) => { const d = shape(n); return d.out.length === 1 && d.out[0][0] === 'out'; }, WRITES = ['set', 'typing'], PLAIN = ['if', 'switch', 'ask', 'repeat', 'each', 'break', 'turns', 'once', 'wait', 'settle'];
// gone says whether an element id has been deleted. Steps go when they point at one, or when nothing that's left leads to them or uses them
export function leftovers(logic, gone) {
  const dead = new Set(), vars = new Set(), nodes = (logic?.nodes || []).filter((n) => shape(n) && !shape(n).note), at = new Map(nodes.map((n) => [n.id, n])), wires = (logic?.wires || []).filter((w) => at.has(w.from) && at.has(w.to)), after = new Map(), uses = new Map();
  for (const w of wires) { const m = w.into === 'in' ? after : uses; m.set(w.from, [...(m.get(w.from) || []), w.to]); }
  // a step that does several things only loses the ones that are gone
  const cut = [], lost = (p) => !!p.el && gone(p.el); for (const n of nodes) if (extras(n) && MORE[n.t].includes('el')) { const l = parts(n); if (l.every((p) => !p.el || lost(p)) && l.some(lost)) dead.add(n.id); else l.forEach((p, i) => { if (lost(p)) cut.unshift([n.id, i + 1]); }); }
  for (const n of nodes) if (n.t !== 'code' && !(extras(n) && MORE[n.t].includes('el')) && shape(n).f.some((f) => f.t === 'el' && n.p[f.k] && gone(n.p[f.k]) && (!f.ph || n.t === 'key'))) dead.add(n.id);
  if (!dead.size) return { nodes: dead, vars, cut };
  const event = (n) => shape(n).g === 'event', reach = (ok) => { const seen = new Set(), go = (id) => { if (seen.has(id)) return; seen.add(id); if (!ok || !dead.has(id) || lonely(at.get(id)) && !event(at.get(id))) (after.get(id) || []).forEach(go); }; nodes.filter((n) => event(n) && !(ok && dead.has(n.id))).forEach((n) => go(n.id)); return seen; };
  const first = reach(false), all = (l) => l && l.every((id) => dead.has(id)), named = (t, name) => nodes.filter((n) => n.t === t && low(n.p.name) === low(name));
  const some = (l) => l.length && l.every((x) => dead.has(x.id));
  const holds = (n, v) => Object.entries(n.p).some(([k, x]) => x === v.id || (typeof x === 'string' && (k === 'code' ? x.includes(v.name) : x.toLowerCase().includes(`{${v.name.toLowerCase()}`)))), read = (v) => nodes.some((n) => !dead.has(n.id) && holds(n, v) && !(WRITES.includes(n.t) && n.p.var === v.id));
  // what comes next, looking past the ones that will be taken out of the middle
  const ahead = (id, seen = new Set()) => (after.get(id) || []).flatMap((x) => { if (seen.has(x)) return []; seen.add(x); return dead.has(x) && lonely(at.get(x)) && after.has(x) ? ahead(x, seen) : [x]; });
  for (let size = 0; size !== dead.size;) {
    size = dead.size; const now = reach(true);
    for (const n of nodes) {
      if (dead.has(n.id)) continue; const d = shape(n), next = after.has(n.id) && ahead(n.id), v = WRITES.includes(n.t) && !extras(n) && logic.vars.find((x) => x.id === n.p.var);
      if ((d.takes && first.has(n.id) && !now.has(n.id)) || (event(n) && all(next)) || (PLAIN.includes(n.t) && all(next)) || (!d.takes && !event(n) && all(uses.get(n.id)))
        || (n.t === 'named' && some(named('call', n.p.name))) || (n.t === 'call' && some(named('named', n.p.name)))
        || (v && (n.t === 'set' || !next || all(next)) && nodes.some((x) => dead.has(x.id) && holds(x, v)) && !read(v))) dead.add(n.id);
    }
  }
  // what's left may only be keeping itself busy, such as a game's timer. If it shared the deleted steps' lines and values, and nothing on the page can tell, it goes too
  const boss = new Map(), top = (x) => { while (boss.has(x)) x = boss.get(x); return x; }, tie = (a, b) => { a = top(a); b = top(b); if (a !== b) boss.set(a, b); };
  wires.forEach((w) => tie(w.from, w.to)); for (const v of logic.vars) nodes.filter((n) => holds(n, v)).forEach((n) => tie(n.id, `value ${v.id}`)); nodes.filter((n) => ['named', 'call'].includes(n.t)).forEach((n) => tie(n.id, `name ${low(n.p.name)}`));
  const hit = new Set([...dead].map(top)), felt = (n) => (n.t === 'go' ? n.p.to !== 'again' : !event(n) && shape(n).takes && !PLAIN.includes(n.t) && !WRITES.includes(n.t) && n.t !== 'call') || shape(n).f.some((f) => f.t === 'el' && n.p[f.k]);
  for (const n of nodes) if (!dead.has(n.id) && felt(n)) hit.delete(top(n.id)); for (const n of nodes) if (hit.has(top(n.id))) dead.add(n.id);
  for (const v of logic.vars) if (nodes.some((n) => dead.has(n.id) && holds(n, v)) && !nodes.some((n) => !dead.has(n.id) && holds(n, v))) vars.add(v.id);
  return { nodes: dead, vars, cut };
}
export function dropLeftovers(logic, { nodes: dead, vars, cut = [] }) {
  for (const [id, i] of cut) { const n = logic.nodes.find((x) => x.id === id); if (n && !dead.has(id)) dropMore(logic, n, i); }
  const at = new Map(logic.nodes.map((n) => [n.id, n])), old = logic.wires, out = [], had = new Set(), add = (w) => { const k = JSON.stringify([w.from, w.port, w.to, w.into]); if (!had.has(k)) { had.add(k); out.push(w); } };
  // a step taken out of the middle leaves the ones either side joined
  const past = (id, seen = new Set()) => { if (!dead.has(id)) return [id]; if (seen.has(id) || !at.has(id) || !lonely(at.get(id))) return []; seen.add(id); return old.filter((w) => w.from === id && w.into === 'in').flatMap((w) => past(w.to, seen)); };
  for (const w of old) { if (dead.has(w.from)) continue; if (!dead.has(w.to)) add(w); else if (w.into === 'in') past(w.to).forEach((to) => add({ ...w, to })); }
  logic.nodes = logic.nodes.filter((n) => !dead.has(n.id)); logic.wires = out; logic.vars = logic.vars.filter((v) => !vars.has(v.id));
}
// the steps after one another from a dot, for as long as they run in a single line. more says they carry on some other way
export function chain(logic, id, port = 'out') {
  const steps = [], seen = new Set([id]);
  for (let from = id, p = port; ;) {
    const next = logic.wires.filter((w) => w.from === from && w.port === p && w.into === 'in'); if (!next.length) return { steps, more: false };
    const n = next.length === 1 && logic.nodes.find((x) => x.id === next[0].to); if (!n || seen.has(n.id) || !shape(n) || logic.wires.filter((w) => w.to === n.id && w.into === 'in').length > 1) return { steps, more: true };
    steps.push(n); seen.add(n.id); if (!lonely(n)) return { steps, more: logic.wires.some((w) => w.from === n.id && w.into === 'in') }; from = n.id; p = 'out';
  }
}
