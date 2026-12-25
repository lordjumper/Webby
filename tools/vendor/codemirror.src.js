import { basicSetup } from 'codemirror';
import { EditorView, keymap } from '@codemirror/view';
import { EditorState, Compartment } from '@codemirror/state';
import { indentWithTab } from '@codemirror/commands';
import { html } from '@codemirror/lang-html';
import { css } from '@codemirror/lang-css';
import { javascript, javascriptLanguage } from '@codemirror/lang-javascript';
import { HighlightStyle, syntaxHighlighting } from '@codemirror/language';
import { tags as t } from '@lezer/highlight';

const style = HighlightStyle.define([
  { tag: [t.keyword, t.operatorKeyword, t.modifier], color: 'var(--code-key)' },
  { tag: [t.string, t.attributeValue, t.special(t.string)], color: 'var(--code-str)' },
  { tag: [t.number, t.bool, t.unit, t.atom, t.color], color: 'var(--code-num)' },
  { tag: [t.tagName, t.className, t.function(t.variableName), t.definition(t.variableName)], color: 'var(--code-name)' },
  { tag: [t.attributeName, t.propertyName], color: 'var(--code-prop)' },
  { tag: t.comment, color: 'var(--ink-3)', fontStyle: 'italic' },
  { tag: [t.bracket, t.punctuation, t.angleBracket], color: 'var(--ink-2)' },
]);
const langs = { html: () => html(), css: () => css(), js: () => javascript() };

// the syntax tree of some JavaScript, without running it
export const parseJs = (code) => javascriptLanguage.parser.parse(code);

export function createEditor(parent, onChange) {
  const lang = new Compartment(), ro = new Compartment();
  let quiet = false;
  const view = new EditorView({
    parent,
    state: EditorState.create({ doc: '', extensions: [
      basicSetup, keymap.of([indentWithTab]), syntaxHighlighting(style), lang.of([]), ro.of([]), EditorView.lineWrapping,
      EditorView.updateListener.of((u) => { if (u.docChanged && !quiet) onChange(view.state.doc.toString()); }),
    ] }),
  });
  return {
    view,
    get: () => view.state.doc.toString(),
    set(text, language, readOnly) {
      quiet = true;
      view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: text }, selection: { anchor: 0 }, effects: [lang.reconfigure(langs[language] ? langs[language]() : []), ro.reconfigure([EditorState.readOnly.of(!!readOnly), EditorView.editable.of(!readOnly)])] });
      quiet = false;
      view.scrollDOM.scrollTop = 0;
    },
    focus: () => view.focus(),
  };
}
