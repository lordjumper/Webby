// Reads a custom code step without running it: the function's inputs, what it returns, and the ways out it picks with go('Name').
const say = (n) => { const s = n.replace(/^\$/, '').replace(/_+/g, ' ').replace(/([a-z\d])([A-Z])/g, '$1 $2').trim().toLowerCase(); return s ? s[0].toUpperCase() + s.slice(1) : n; };
export const SAMPLE = `function addTax(price, rate = 20) {
  const tax = price * rate / 100;
  return { tax, total: price + tax };
}
`;
const FN = ['FunctionDeclaration', 'FunctionExpression', 'ArrowFunction', 'MethodDeclaration'];
const kids = (n) => { const out = []; for (let c = n.firstChild; c; c = c.nextSibling) out.push(c); return out; };
const plain = (s) => { try { return JSON.parse(s.replace(/^'(.*)'$/s, (_, x) => `"${x.replace(/\\'/g, "'").replace(/"/g, '\\"')}"`)); } catch { return null; } };
export const portKey = (kind, name) => `${kind}_${name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '_')}`;

export async function readCode(code) {
  const { parseJs } = await import('./vendor/codemirror.js'), tree = parseJs(code), text = (n) => code.slice(n.from, n.to), line = (at) => code.slice(0, at).split('\n').length, fail = (err, at) => ({ err: at === undefined ? err : `Line ${line(at)}: ${err}` });
  if (!code.trim()) return fail('Write a function here.');
  let broken = -1; tree.iterate({ enter: (n) => { if (broken < 0 && n.type.isError) broken = n.from; } });
  if (broken >= 0) return fail('something is missing or doesn’t belong here.', broken);
  let fn, name;
  for (const n of kids(tree.topNode)) {
    if (/^(Import|Export)/.test(n.name)) return fail('import and export don’t work in a step.', n.from);
    if (fn) continue;
    if (n.name === 'FunctionDeclaration') { fn = n; name = text(n.getChild('VariableDefinition')); } else if (n.name === 'VariableDeclaration') { const f = n.getChild('ArrowFunction') || n.getChild('FunctionExpression'), v = n.getChild('VariableDefinition'); if (f && v) { fn = f; name = text(v); } }
  }
  if (!fn) return fail('Write it as a function, such as function double(number) { … }');
  const ins = [], params = fn.getChild('ParamList');
  for (const [i, p] of params ? kids(params).entries() : []) {
    if (['ObjectPattern', 'ArrayPattern', 'Spread'].includes(p.name)) return fail('give each input a plain name.', p.from);
    if (p.name !== 'VariableDefinition') continue;
    const n = text(p), after = kids(params).slice(i + 1), d = after[0]?.name === 'Equals' ? text(after[1]) : '';
    ins.push({ n, l: say(n), el: n.startsWith('$'), ph: d ? String(plain(d) ?? d) : '' });
  }
  const gives = new Map(), outs = new Map(), body = fn.getChild('Block'); let next = false;
  const literal = (e) => { // what an identifier was set to in this function
    if (e?.name !== 'VariableName' || !body) return e;
    let hit; const at = text(e); const go = (n) => { for (const c of kids(n)) { if (hit) return; if (c.name === 'VariableDeclaration' && c.getChild('VariableDefinition') && text(c.getChild('VariableDefinition')) === at) { hit = c.getChild('ObjectExpression'); if (hit) return; } if (!FN.includes(c.name)) go(c); } }; go(body); return hit || e;
  };
  const values = (e) => {
    while (e?.name === 'ParenthesizedExpression') e = kids(e)[1];
    if (e?.name === 'ConditionalExpression') { const k = kids(e); values(k[2]); values(k[4]); return; }
    if (e?.name === 'CallExpression' && text(e.firstChild) === 'go') {
      const args = kids(e.getChild('ArgList')).filter((x) => !/^[(),]$/.test(x.name)), words = (x) => (x?.name === 'String' ? [plain(text(x))] : x?.name === 'ParenthesizedExpression' ? words(kids(x)[1]) : x?.name === 'ConditionalExpression' ? [words(kids(x)[2]), words(kids(x)[4])].flat() : [null]), labels = words(args[0]);
      if (!labels.every(Boolean)) throw Object.assign(new Error('write the way out in quotes, such as go(\'Found\').'), { at: e.from });
      labels.forEach((l) => outs.set(portKey('go', l), l)); if (args[1]) keep(args[1]); return;
    }
    next = true; if (e) keep(e);
  };
  const keep = (e) => {
    e = literal(e); while (e?.name === 'ParenthesizedExpression') e = kids(e)[1];
    if (e?.name === 'ObjectExpression') { for (const p of e.getChildren('Property')) { const k = p.getChild('PropertyDefinition') || p.getChild('String'); if (k) { const n = k.name === 'String' ? plain(text(k)) : text(k); if (n) gives.set(n, say(n)); } } return; }
    if (e && !['null', 'BooleanLiteral'].includes(e.name) || e?.name === 'BooleanLiteral') gives.set('', 'Result');
  };
  try {
    if (!body) values(fn.lastChild);
    else {
      const go = (n) => { for (const c of kids(n)) { if (FN.includes(c.name)) continue; if (c.name === 'ReturnStatement') values(kids(c).find((x) => x.name !== 'return' && x.name !== ';')); else go(c); } }; go(body);
    }
  } catch (e) { return fail(e.message, e.at); }
  if (next || !outs.size) outs.set('out', 'Next');
  return { fn: name, l: say(name), ins, outs: [...outs], gives: [...gives] };
}
