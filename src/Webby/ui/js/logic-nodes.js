// What each logic step looks like. runtime/webby-logic.js has what each one does.
const val = (k, l, d = '', x = {}) => ({ k, l, t: 'val', d, ...x });
const line = (k, l, ph, d = '', x = {}) => ({ k, l, t: 'text', d, ph, ...x });
const elem = (l = 'Element', k = 'el', x = {}) => ({ k, l, t: 'el', d: '', ...x });
const pick = (k, l, o, x = {}) => ({ k, l, t: 'pick', o, d: o[0][0], ...x });
const which = (l = 'Value') => ({ k: 'var', l, t: 'var', d: '' });
const table = () => ({ k: 'var', l: 'Table', t: 'var', d: '', kind: 'table' }), column = (l = 'Column', k = 'col', x = {}) => ({ k, l, t: 'col', d: 'id', ...x });
const on = (...ops) => ({ when: (p) => ops.includes(p.op) }), off = (...ops) => ({ when: (p) => !ops.includes(p.op) });
const TESTS = [['is', 'is'], ['not', 'is not'], ['more', 'is more than'], ['less', 'is less than'], ['least', 'is at least'], ['most', 'is at most'], ['has', 'contains'], ['starts', 'starts with'], ['ends', 'ends with'], ['oneof', 'is one of'], ['empty', 'is empty'], ['full', 'is not empty'], ['yes', 'is yes'], ['no', 'is no'], ['number', 'is a number'], ['email', 'is an email address']];
const test = [val('a', 'This', '', { ph: 'Text, number or {value}' }), pick('op', '', TESTS), val('b', 'That', '', off('empty', 'full', 'yes', 'no', 'number', 'email'))];
const NEXT = [['out', 'Next']];

export const GROUPS = [['event', 'When'], ['flow', 'Decide'], ['action', 'Do'], ['value', 'Work out'], ['table', 'Tables'], ['game', 'Games'], ['own', 'Your own']];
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
  changed: { g: 'event', l: 'When a value changes', i: 'activity', f: [which()], gives: [['value', 'New value']], say: 'Runs whenever one of your values becomes something new.' },
  named: { g: 'event', l: 'When told to', i: 'megaphone', f: [line('name', 'Name', 'show question')], say: 'Runs when a Tell step uses the same name. Good for steps you need in several places.' },

  if: { g: 'flow', l: 'If', i: 'git-fork', f: test, out: [['yes', 'Yes'], ['no', 'No']], say: 'Asks a yes or no question, then goes one way or the other.' },
  switch: { g: 'flow', l: 'Pick a way', i: 'split', f: [val('v', 'This'), line('cases', 'Could be', 'small, medium, large', 'red, blue')], say: 'Looks at something and goes a different way for each thing it could be.' },
  ask: { g: 'flow', l: 'Ask yes or no', i: 'message-circle-question-mark', f: [val('v', 'Question', '', { ph: 'Delete this?' }), line('yes', 'Yes button', 'Yes', 'Yes'), line('no', 'No button', 'No', 'No')], out: [['yes', 'They said yes'], ['no', 'They said no']], say: 'Shows a small box with a question and waits for the answer.' },
  repeat: { g: 'flow', l: 'Repeat', i: 'repeat', f: [val('n', 'Times', '3')], out: [['each', 'Each time'], ['done', 'Then']], gives: [['count', 'Which time']], say: 'Does the same steps a number of times.' },
  each: { g: 'flow', l: 'For each in a list', i: 'list-ordered', f: [val('v', 'List')], out: [['each', 'Each one'], ['done', 'Then']], gives: [['item', 'The item'], ['count', 'Its number']], say: 'Goes through a list and does the same steps for every item.' },
  break: { g: 'flow', l: 'Stop repeating', i: 'octagon-x', out: [], say: 'Leaves the repeat it is inside early, and carries on after it.' },
  turns: { g: 'flow', l: 'Take turns', i: 'route', f: [pick('n', 'Ways', [['2', 'Two'], ['3', 'Three'], ['4', 'Four']])], say: 'Goes the first way, then the second, then back to the first.' },
  once: { g: 'flow', l: 'Only once', i: 'repeat-1', say: 'Lets things through the first time, and stops them after that.' },
  wait: { g: 'flow', l: 'Wait', i: 'hourglass', f: [val('n', 'Seconds', '1')], say: 'Pauses for a moment before the next step.' },
  settle: { g: 'flow', l: 'Wait for a pause', i: 'circle-pause', f: [val('n', 'Seconds', '0.4')], say: 'Waits until things stop happening. Put it after typing, so a search runs once and not on every letter.' },
  call: { g: 'flow', l: 'Tell', i: 'megaphone', f: [line('name', 'Name', 'show question')], say: 'Starts every When told to step with this name, then carries on.' },

  set: { g: 'action', l: 'Change a value', i: 'variable', f: [which(), pick('op', 'How', [['set', 'Set to'], ['add', 'Add number'], ['sub', 'Take away number'], ['append', 'Put on the end'], ['pop', 'Remove the last one'], ['drop', 'Remove from list'], ['put', 'Replace list item'], ['cut', 'Remove list item'], ['flip', 'Switch yes and no'], ['reset', 'Back to the start']]), val('n', 'Item no.', '1', on('put', 'cut')), val('v', (p) => (p.op === 'set' ? 'To' : p.op === 'put' ? 'With' : 'This'), '', off('pop', 'flip', 'reset', 'cut'))], say: 'Changes something the page remembers, like a score or a basket.' },
  text: { g: 'action', l: 'Change the text', i: 'type', f: [elem(), val('v', 'To', '', { ph: 'Score: {score}' })], say: 'Writes new words into a text, button or field.' },
  show: { g: 'action', l: 'Show or hide', i: 'eye', f: [elem(), pick('op', '', [['show', 'Show'], ['hide', 'Hide'], ['flip', 'Switch']])], say: 'Makes an element appear or disappear.' },
  message: { g: 'action', l: 'Show a message', i: 'message-square-text', f: [val('v', 'Message', '', { ph: 'Added to your basket' })], say: 'Shows a small note at the bottom of the screen for a few seconds.' },
  look: { g: 'action', l: 'Move, size or fade', i: 'move', f: [elem(), pick('op', '', [['x', 'Move across'], ['y', 'Move down'], ['size', 'Size'], ['turn', 'Turn'], ['fade', 'See-through'], ['w', 'Width'], ['h', 'Height']]), val('v', (p) => ({ size: 'To, in %', fade: 'To, in %', turn: 'Degrees' }[p.op] || 'Pixels'), '', { ph: '100' }), line('s', 'Seconds', '0.3', '0.3')], say: 'Moves, turns, resizes or fades an element smoothly.' },
  colour: { g: 'action', l: 'Change a colour', i: 'palette', f: [elem(), pick('op', 'Part', [['fill', 'Background'], ['text', 'Text'], ['edge', 'Border']]), { k: 'v', l: 'Colour', t: 'color', d: 'var(--accent)' }], say: 'Gives an element a new background, text or border colour.' },
  move: { g: 'action', l: 'Animate', i: 'sparkles', f: [elem(), pick('op', '', [['shake', 'Shake'], ['pop', 'Pop'], ['flash', 'Flash'], ['spin', 'Spin'], ['drop', 'Drop in'], ['own', 'Its click animation']])], say: 'Plays a quick animation, like a shake for a wrong answer.' },
  picture: { g: 'action', l: 'Change the picture', i: 'image', f: [elem('Image'), val('v', 'To', '', { ph: 'Choose or type', file: 'images' })], say: 'Swaps an image for another one.' },
  media: { g: 'action', l: 'Play or pause', i: 'circle-play', f: [elem('Video or audio'), pick('op', '', [['flip', 'Switch'], ['play', 'Play'], ['pause', 'Pause'], ['again', 'Play from the start']])], say: 'Plays or pauses a video or sound on the page.' },
  sound: { g: 'action', l: 'Play a sound', i: 'volume-2', f: [pick('op', '', [['good', 'Good'], ['bad', 'Bad'], ['win', 'Win'], ['tick', 'Tick'], ['own', 'My own file']]), val('v', 'File', '', { file: 'other', ...on('own') })], say: 'Plays a short sound. Four are built in, or use your own.' },
  make: { g: 'action', l: 'Add a copy', i: 'copy-plus', f: [elem('Copy this'), val('item', '{item}', '', { ph: 'Goes where it says {item}' }), val('tag', 'Tag', '', { ph: 'To tell them apart' })], say: 'Adds another copy of an element, like a new row in a list. Text such as {name} inside it gets filled in. The original stays hidden.' },
  empty: { g: 'action', l: 'Remove', i: 'trash-2', f: [elem(), pick('op', '', [['all', 'All its copies'], ['last', 'The last copy'], ['it', 'The element itself']])], say: 'Takes copies off the page, or the element itself.' },
  onecopy: { g: 'action', l: 'Work on one copy', i: 'copy-check', f: [elem('Copy of'), val('tag', 'With the tag')], out: [['out', 'Found it'], ['none', 'No such copy']], say: 'Finds the copy with this tag. The steps after it change that copy and nothing else.' },
  class: { g: 'action', l: 'Change a class', i: 'tag', f: [elem(), pick('op', '', [['on', 'Add'], ['off', 'Remove'], ['flip', 'Switch'], ['only', 'Add, and take it off the others']]), val('v', 'Class', 'is-active')], say: 'Turns a CSS style on or off. Good for an active tab or button.' },
  able: { g: 'action', l: 'Lock or unlock', i: 'lock', f: [elem('Button or field'), pick('op', '', [['off', 'Lock'], ['on', 'Unlock']])], say: 'Stops a button or field from being used, or lets it be used again. A group locks everything inside.' },
  focus: { g: 'action', l: 'Put the cursor in', i: 'text-cursor', f: [elem('Field'), pick('op', '', [['keep', 'Keep its text'], ['clear', 'Empty it first']]), val('at', 'After letter', '', { ph: 'The last one', ...on('keep') })], say: 'Puts the typing cursor in a field, so people can start typing.' },
  copytext: { g: 'action', l: 'Copy to the clipboard', i: 'clipboard-copy', f: [val('v', 'Text')], say: 'Copies some text, ready to paste somewhere else.' },
  savefile: { g: 'action', l: 'Save a file', i: 'file-down', f: [val('name', 'File name', 'notes.txt'), val('v', 'What’s in it')], say: 'Downloads some text as a file on the visitor’s device.' },
  scroll: { g: 'action', l: 'Scroll to', i: 'arrow-down', f: [elem()], say: 'Scrolls the page to an element.' },
  go: { g: 'action', l: 'Go to', i: 'external-link', f: [{ k: 'to', l: 'Page', t: 'page', d: 'again' }, val('url', 'Address', '', { ph: 'https://', when: (p) => p.to === 'url' })], out: [], say: 'Opens another page or web address, or starts this page again.' },
  fetch: { g: 'action', l: 'Use a web address', i: 'globe', f: [pick('op', '', [['get', 'Get from it'], ['send', 'Send to it']]), val('url', 'Address', '', { ph: 'https://' }), val('v', 'What to send', '', on('send')), line('path', 'Keep only', 'items.name')], out: [['out', 'It worked'], ['failed', 'It didn’t']], gives: [['out', 'What came back']], say: 'Gets information from another website or service, or sends some to it.' },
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
  list: { g: 'value', l: 'From a list', i: 'list', f: [val('v', 'List', '', { ph: '{words} or red, blue' }), pick('op', '', [['item', 'item number'], ['random', 'a random one'], ['count', 'how many'], ['place', 'place of'], ['find', 'only ones containing'], ['sum', 'added up'], ['big', 'the biggest'], ['small', 'the smallest'], ['sort', 'in order'], ['back', 'back to front'], ['unique', 'without repeats'], ['shuffle', 'shuffled'], ['join', 'joined with']]), val('n', '', '1', on('item', 'place', 'join', 'find'))], gives: [['out', 'Result']], say: 'Takes one thing out of a list, or counts, sorts, searches or adds it up.' },
  time: { g: 'value', l: 'Date and time', i: 'clock', f: [pick('op', '', [['day', 'Day number'], ['date', 'Today’s date'], ['weekday', 'Weekday'], ['month', 'Month'], ['year', 'Year'], ['hour', 'Hour'], ['minute', 'Minute'], ['seconds', 'Seconds, always counting'], ['until', 'Days until']]), val('v', 'Date', '', { ph: '2027-06-01', ...on('until') })], gives: [['out', 'Result']], say: 'The date or time right now. Day number goes up by one each day, for daily puzzles.' },
  about: { g: 'value', l: 'About an element', i: 'scan', f: [elem(), pick('op', '', [['shown', 'is it showing'], ['count', 'how many things inside'], ['w', 'its width'], ['h', 'its height'], ['x', 'distance from the left'], ['y', 'distance from the top'], ['class', 'does it have the class']]), val('v', 'Class', 'is-active', on('class'))], gives: [['out', 'Result']], say: 'Finds out an element’s size or place, or whether it’s showing.' },
  screen: { g: 'value', l: 'Screen and mouse', i: 'monitor-smartphone', f: [pick('op', '', [['phone', 'is it a phone'], ['dark', 'is it in dark mode'], ['w', 'screen width'], ['h', 'screen height'], ['mx', 'mouse, from the left'], ['my', 'mouse, from the top'], ['lang', 'their language']])], gives: [['out', 'Result']], say: 'Tells you about the visitor’s screen and mouse.' },
  address: { g: 'value', l: 'From the address', i: 'link', f: [line('name', 'Name', 'name')], gives: [['out', 'Text']], say: 'Reads the end of the web address. With ?name=Sam, asking for name gives Sam.' },

  addrow: { g: 'table', l: 'Add a row', i: 'list-plus', takes: true, out: NEXT, f: [table(), pick('op', 'Where', [['end', 'At the end'], ['start', 'At the start'], ['after', 'After row'], ['before', 'Before row']])], gives: [['id', 'Its id']], say: 'Puts a new row in a table, such as a new note. It gets an id of its own, so you can find it again.' },
  setrow: { g: 'table', l: 'Change a row', i: 'pencil-line', takes: true, out: NEXT, f: [table(), val('id', 'Row id'), column(), pick('op', 'How', [['set', 'Set to'], ['add', 'Add number'], ['flip', 'Switch yes and no']]), val('v', 'This', '', off('flip'))], say: 'Changes one thing in one row, such as ticking off a to-do.' },
  moverow: { g: 'table', l: 'Move a row', i: 'arrow-up-down', takes: true, out: NEXT, f: [table(), val('id', 'Row id'), pick('op', 'To', [['before', 'Before row'], ['after', 'After row'], ['up', 'One up'], ['down', 'One down'], ['start', 'The start'], ['end', 'The end']]), val('to', 'Row id', '', on('before', 'after'))], say: 'Puts a row somewhere else in its table. Join it to “When dragged into place”.' },
  cutrow: { g: 'table', l: 'Remove rows', i: 'list-x', takes: true, out: NEXT, f: [table(), column('Where'), val('v', 'Is')], say: 'Takes out every row that matches, such as all the to-dos on one page.' },
  rows: { g: 'table', l: 'Find rows', i: 'table-2', takes: false, out: [], f: [table(), column('Where', 'col', { any: 'Any column', none: 'All rows', d: '' }), pick('op', '', [['is', 'is'], ['not', 'is not'], ['has', 'contains'], ['yes', 'is yes'], ['no', 'is no'], ['more', 'is more than'], ['less', 'is less than']], { when: (p) => !!p.col }), val('v', 'This', '', { when: (p) => !!p.col && !['yes', 'no'].includes(p.op) }), column('In order of', 'by', { none: 'As they are', d: '' })], gives: [['out', 'Rows'], ['count', 'How many'], ['first', 'Id of the first']], say: 'Finds the rows that match, to show or count them. Join Rows to “For each in a list”.' },
  cell: { g: 'table', l: 'From a row', i: 'table-properties', takes: false, out: [], f: [table(), val('id', 'Row id'), column(), val('among', 'Only among', '', { ph: 'Every row' })], gives: [['out', 'What’s there'], ['next', 'Id of the row after'], ['prev', 'Id of the row before'], ['place', 'Its place']], say: 'Reads one thing from one row, such as a note’s title.' },

  typing: { g: 'game', l: 'Type a guess', i: 'keyboard', f: [which('Keep it in'), val('n', 'Letters', '5'), val('key', 'Key', '', { ph: 'The one just pressed' })], out: [['typed', 'After each letter'], ['sent', 'Enter, all filled'], ['short', 'Enter, too short']], say: 'Collects letters as someone types, and handles Enter and Delete.' },
  fill: { g: 'game', l: 'Fill tiles', i: 'grid-3x3', f: [elem('Row, board or group'), val('v', 'With', '', { ph: '{guess}' }), val('row', 'Row', '1')], say: 'Puts one letter in each tile, or one list item in each.' },
  check: { g: 'game', l: 'Check a guess', i: 'spell-check', f: [val('a', 'Guess', '{guess}'), val('b', 'Answer', '{answer}'), elem('Board'), val('row', 'Row', '1'), elem('Letter buttons', 'keys', { ph: 'None' }), { k: 'right', l: 'Right place', t: 'color', d: '#2f8f5b' }, { k: 'near', l: 'Wrong place', t: 'color', d: '#b98900' }, { k: 'miss', l: 'Not in it', t: 'color', d: '#5b6067' }], out: [['right', 'Right'], ['wrong', 'Wrong']], gives: [['count', 'Letters in place']], say: 'Colours each letter of a guess and says if the word is right.' },
  steer: { g: 'game', l: 'Move with arrow keys', i: 'gamepad-2', f: [elem(), val('n', 'Speed', '300'), pick('op', '', [['both', 'All four ways'], ['x', 'Left and right'], ['y', 'Up and down']])], say: 'Lets people move an element with the arrow keys. It stays inside the box it’s in.' },
  touching: { g: 'game', l: 'Are they touching', i: 'square-stack', f: [elem('This'), elem('That', 'el2')], gives: [['out', 'Yes or no']], say: 'Answers yes when two elements overlap, like a player and a coin.' },
  confetti: { g: 'game', l: 'Confetti', i: 'party-popper', say: 'Throws confetti over the page.' },

  code: { g: 'own', l: 'Custom code', i: 'braces', say: 'Write your own step in JavaScript. When you’re done it folds up, with a dot for each input and output in your code.' },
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
export function shape(n) {
  const d = NODES[n.t]; if (!d) return d;
  if (n.t === 'switch') return { ...d, out: [...cases(n.p), ['else', 'Anything else']] };
  // a new row has a box for each column of its table
  if (n.t === 'addrow') return { ...d, f: [d.f[0], ...(n.p.cols || []).map((c) => val(`c_${c}`, c)), d.f[1], val('at', 'Row id', '', on('after', 'before'))] };
  if (n.t === 'turns') return { ...d, out: ['First', 'Second', 'Third', 'Fourth'].slice(0, Number(n.p.n) || 2).map((l, i) => [`t${i}`, l]) };
  if (n.t === 'code') { const s = n.p.shape; if (!s) return { ...d, out: NEXT }; return { ...d, l: s.l || d.l, f: s.ins.map((x) => (x.el ? { ...elem(x.l, `in_${x.n}`), code: x.n } : { ...val(`in_${x.n}`, x.l, '', { ph: x.ph }), code: x.n })), out: s.outs, gives: s.gives.map(([k, l]) => [`v_${k}`, l]) }; }
  return d;
}
export const visible = (n) => shape(n).f.filter((f) => !f.when || f.when(n.p));

// swap what a graph points at, for copied pages
export function retarget(logic, ids) {
  (logic?.nodes || []).forEach((n) => shape(n)?.f.forEach((f) => { if (f.t === 'el' && ids[n.p[f.k]]) n.p[f.k] = ids[n.p[f.k]]; }));
  return logic;
}
// element ids become classes, pages become addresses, and unfinished parts are left out
export function forSite(logic, env) {
  if (!logic?.nodes?.length) return null;
  const nodes = logic.nodes.filter((n) => NODES[n.t] && !(n.t === 'code' && (!n.p.shape || n.p.err))), at = new Map(nodes.map((n) => [n.id, n]));
  // files that are only named in here still need to go along
  const files = (v) => { if (Array.isArray(v)) return v.map(files); if (typeof v !== 'string' || !v.startsWith('assets/')) return v; env.assets?.add(v); return env.asset ? env.asset(v) : v; };
  const out = nodes.map((n) => ({ id: n.id, t: n.t, p: { ...Object.fromEntries(visible(n).map((f) => {
    const v = n.p[f.k] ?? f.d;
    if (f.t === 'el') { const e = v && env.find(v); return [f.k, e ? `.${e.cls}` : '']; }
    return [f.k, f.t === 'page' && String(v).startsWith('page:') ? env.href(v) : files(v)];
  }).filter(([, v]) => v !== '')), ...(n.t === 'switch' ? { cases: cases(n.p) } : {}), ...(n.t === 'addrow' ? { cols: n.p.cols || [] } : {}), ...(n.t === 'code' ? { ins: visible(n).map((f) => [f.k, f.t === 'el' ? 1 : 0]), gives: n.p.shape.gives.map((g) => g[0]) } : {}) } }));
  const has = (n, list, k) => shape(n)[list].some((x) => x[0] === k);
  const wires = logic.wires.filter((w) => at.has(w.from) && at.has(w.to) && (has(at.get(w.from), w.into === 'in' ? 'out' : 'gives', w.port)) && (w.into === 'in' || visible(at.get(w.to)).some((f) => f.k === w.into)));
  wires.sort((a, b) => at.get(a.to).y - at.get(b.to).y); // top to bottom
  const graph = { vars: logic.vars.map(({ id, name, type, value, keep, cols }) => ({ id, name, type, value: files(value), ...(cols ? { cols } : {}), ...(keep ? { keep } : {}) })), nodes: out, wires: wires.map((w) => [w.from, w.port, w.to, w.into]) };
  // custom steps are written out as they are, each in a wrapper of its own
  const own = nodes.filter((n) => n.t === 'code').map((n) => `  ${JSON.stringify(n.id)}: (go) => {\n${n.p.code.trimEnd()}\nreturn ${n.p.shape.fn};\n  }`);
  graph.js = `WebbyLogic.start(${JSON.stringify(graph)}${own.length ? `, {\n${own.join(',\n')}\n}` : ''});\n`;
  return graph;
}
export function logicProblems(page, find) {
  const l = page.logic, out = []; if (!l) return out;
  for (const n of l.nodes) {
    const d = shape(n); if (!d) continue;
    if (n.t === 'code' && n.p.err) { out.push({ id: n.id, text: `“${d.l}” has a mistake in its code. ${n.p.err}` }); continue; }
    if (!l.wires.some((w) => w.from === n.id || w.to === n.id) && d.g !== 'event') continue;
    for (const f of visible(n)) if ((f.t === 'el' && !f.ph && !find(n.p[f.k])) || (f.t === 'var' && !l.vars.some((v) => v.id === n.p[f.k] && (!f.kind || v.type === f.kind)))) { out.push({ id: n.id, text: `“${d.l}” needs ${f.t === 'el' ? 'an element' : f.kind ? 'a table' : 'a value'}` }); break; }
  }
  return out;
}
