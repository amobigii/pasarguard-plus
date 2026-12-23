import { loader } from '@monaco-editor/react'
import * as monaco from 'monaco-editor'
import editorWorker from 'monaco-editor/esm/vs/editor/editor.worker?worker'
import jsonWorker from 'monaco-editor/esm/vs/language/json/json.worker?worker'

type MonacoInstance = NonNullable<Parameters<typeof loader.config>[0]['monaco']>

type MonacoWorkerFactory = (workerId: string, label: string) => Worker

type MonacoEnvironmentShape = {
  getWorker?: MonacoWorkerFactory
}

type MonacoGlobal = typeof globalThis & {
  MonacoEnvironment?: MonacoEnvironmentShape
}

const monacoGlobal = typeof self === 'undefined' ? null : (self as MonacoGlobal)

if (monacoGlobal && !monacoGlobal.MonacoEnvironment?.getWorker) {
  monacoGlobal.MonacoEnvironment = {
    ...monacoGlobal.MonacoEnvironment,
    getWorker(_, label) {
      if (label === 'json') {
        return new jsonWorker()
      }

      return new editorWorker()
    },
  }
}

// Bun exposes Monaco through a symlinked package path, which makes the loader's
// Monaco type and the imported Monaco value look different to TypeScript even
// though they are the same runtime module.
loader.config({ monaco: monaco as unknown as MonacoInstance })


// Panel themes: transparent editor surface (the glass shows through), calm modern palette.
export const PANEL_MONACO_DARK = 'panel-glass-dark'
export const PANEL_MONACO_LIGHT = 'panel-glass-light'

monaco.editor.defineTheme(PANEL_MONACO_DARK, {
  base: 'vs-dark',
  inherit: true,
  rules: [
    { token: '', foreground: 'D6DEEB' },
    { token: 'comment', foreground: '5C6B8A', fontStyle: 'italic' },
    { token: 'string', foreground: '9BE9A8' },
    { token: 'string.key.json', foreground: '7DD3FC' },
    { token: 'string.value.json', foreground: '9BE9A8' },
    { token: 'number', foreground: 'FBBF77' },
    { token: 'keyword', foreground: 'C4A7FF' },
    { token: 'delimiter', foreground: '8B9BBF' },
    { token: 'type', foreground: '7DD3FC' },
    { token: 'tag', foreground: 'FF8FA3' },
    { token: 'attribute.name', foreground: 'FBBF77' },
  ],
  colors: {
    'editor.background': '#00000000',
    'editor.foreground': '#D6DEEB',
    'editorGutter.background': '#00000000',
    'editor.lineHighlightBackground': '#FFFFFF0A',
    'editor.lineHighlightBorder': '#00000000',
    'editorLineNumber.foreground': '#4A5878',
    'editorLineNumber.activeForeground': '#9DB2E8',
    'editor.selectionBackground': '#4F8CFF44',
    'editor.inactiveSelectionBackground': '#4F8CFF22',
    'editorCursor.foreground': '#7DD3FC',
    'editorIndentGuide.background1': '#FFFFFF10',
    'editorIndentGuide.activeBackground1': '#FFFFFF2A',
    'editorWidget.background': '#141824EE',
    'editorWidget.border': '#FFFFFF1A',
    'editorSuggestWidget.background': '#141824F2',
    'editorSuggestWidget.border': '#FFFFFF1A',
    'editorSuggestWidget.selectedBackground': '#4F8CFF33',
    'scrollbarSlider.background': '#FFFFFF14',
    'scrollbarSlider.hoverBackground': '#FFFFFF26',
    'scrollbarSlider.activeBackground': '#FFFFFF33',
    'minimap.background': '#00000000',
    'diffEditor.insertedTextBackground': '#34D39926',
    'diffEditor.removedTextBackground': '#FB718526',
  },
})

monaco.editor.defineTheme(PANEL_MONACO_LIGHT, {
  base: 'vs',
  inherit: true,
  rules: [
    { token: '', foreground: '1F2A44' },
    { token: 'comment', foreground: '8A97B4', fontStyle: 'italic' },
    { token: 'string', foreground: '0F8A4C' },
    { token: 'string.key.json', foreground: '1D6FD6' },
    { token: 'string.value.json', foreground: '0F8A4C' },
    { token: 'number', foreground: 'C2610C' },
    { token: 'keyword', foreground: '7C3AED' },
    { token: 'delimiter', foreground: '6B7AA0' },
    { token: 'type', foreground: '1D6FD6' },
    { token: 'tag', foreground: 'D6336C' },
    { token: 'attribute.name', foreground: 'C2610C' },
  ],
  colors: {
    'editor.background': '#FFFFFF00',
    'editor.foreground': '#1F2A44',
    'editorGutter.background': '#FFFFFF00',
    'editor.lineHighlightBackground': '#2563EB0D',
    'editor.lineHighlightBorder': '#00000000',
    'editorLineNumber.foreground': '#9AA7C4',
    'editorLineNumber.activeForeground': '#3D5A99',
    'editor.selectionBackground': '#2563EB33',
    'editor.inactiveSelectionBackground': '#2563EB1A',
    'editorCursor.foreground': '#2563EB',
    'editorIndentGuide.background1': '#1F2A4412',
    'editorIndentGuide.activeBackground1': '#1F2A442A',
    'editorWidget.background': '#FFFFFFF2',
    'editorWidget.border': '#1F2A441F',
    'editorSuggestWidget.background': '#FFFFFFF5',
    'editorSuggestWidget.border': '#1F2A441F',
    'editorSuggestWidget.selectedBackground': '#2563EB1F',
    'minimap.background': '#FFFFFF00',
    'diffEditor.insertedTextBackground': '#16A34A22',
    'diffEditor.removedTextBackground': '#E11D4822',
  },
})
