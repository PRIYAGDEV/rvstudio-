import Editor, { type BeforeMount, type OnMount } from '@monaco-editor/react';
import { useEffect, useRef, type MutableRefObject } from 'react';
import type { editor } from 'monaco-editor';
import { Icon } from '../components/Icon';
import type { CursorPosition, EditorDocument, Settings } from '../state/types';
import { monaco } from './monaco';

interface EditorAreaProps {
  documents: EditorDocument[];
  activePath: string;
  settings: Settings;
  editorRef: MutableRefObject<editor.IStandaloneCodeEditor | null>;
  onSelect: (path: string) => void;
  onChange: (path: string, content: string) => void;
  onClose: (path: string) => void;
  onTogglePin: (path: string) => void;
  onCursor: (position: CursorPosition) => void;
  breakpoints: number[];
  currentLine?: number;
  onToggleBreakpoint: (path: string, line: number) => void;
}

const themeNames = {
  dark: 'msv-dark',
  light: 'msv-light',
  blue: 'msv-blue',
};

function languageName(language: string): string {
  if (language === 'c') return 'cpp';
  if (language === 'jsx') return 'javascript';
  if (language === 'tsx') return 'typescript';
  return language;
}

function debugDecorations(props: EditorAreaProps): editor.IModelDeltaDecoration[] {
  const decorations: editor.IModelDeltaDecoration[] = props.breakpoints.map((line) => ({
    range: new monaco.Range(line, 1, line, 1),
    options: {
      isWholeLine: false,
      glyphMarginClassName: 'msv-breakpoint-glyph',
      glyphMarginHoverMessage: { value: 'Breakpoint' },
    },
  }));
  if (props.currentLine) {
    decorations.push({
      range: new monaco.Range(props.currentLine, 1, props.currentLine, 1),
      options: {
        isWholeLine: true,
        className: 'msv-debug-current-line',
        glyphMarginClassName: 'msv-debug-current-glyph',
      },
    });
  }
  return decorations;
}

export function EditorArea(props: EditorAreaProps) {
  const propsRef = useRef(props);
  const decorationsRef = useRef<editor.IEditorDecorationsCollection | null>(null);
  propsRef.current = props;
  const active = props.documents.find((document) => document.path === props.activePath);
  const ordered = [...props.documents].sort((left, right) => Number(right.pinned) - Number(left.pinned));

  useEffect(() => {
    props.editorRef.current?.focus();
  }, [props.activePath, props.editorRef]);

  useEffect(() => {
    decorationsRef.current?.set(debugDecorations(props));
  }, [props.breakpoints, props.currentLine, props.activePath]);

  const beforeMount: BeforeMount = (instance) => {
    instance.editor.defineTheme('msv-dark', {
      base: 'vs-dark',
      inherit: true,
      rules: [],
      colors: {
        'editor.background': '#1e1e1e',
        'editor.lineHighlightBackground': '#2d2d30',
        'editorLineNumber.foreground': '#6e7681',
        'editorLineNumber.activeForeground': '#c8c8c8',
        'editorIndentGuide.background1': '#333337',
      },
    });
    instance.editor.defineTheme('msv-light', {
      base: 'vs',
      inherit: true,
      rules: [],
      colors: { 'editor.background': '#ffffff', 'editor.lineHighlightBackground': '#f3f3f3' },
    });
    instance.editor.defineTheme('msv-blue', {
      base: 'vs-dark',
      inherit: true,
      rules: [],
      colors: {
        'editor.background': '#17243a',
        'editor.lineHighlightBackground': '#22334e',
        'editorLineNumber.foreground': '#7189aa',
        'editorLineNumber.activeForeground': '#d7e6f7',
      },
    });
  };

  const onMount: OnMount = (instance) => {
    props.editorRef.current = instance;
    decorationsRef.current = instance.createDecorationsCollection();
    decorationsRef.current.set(debugDecorations(propsRef.current));
    instance.onMouseDown((event) => {
      if (event.target.type === monaco.editor.MouseTargetType.GUTTER_GLYPH_MARGIN && event.target.position) {
        event.event.preventDefault();
        propsRef.current.onToggleBreakpoint(propsRef.current.activePath, event.target.position.lineNumber);
      }
    });
    instance.onDidChangeCursorPosition((event) => {
      props.onCursor({ line: event.position.lineNumber, column: event.position.column });
    });
    instance.focus();
  };

  if (!active) return null;

  return (
    <section className="editor-area" aria-label="Code editor">
      <div className="document-tabs" role="tablist">
        {ordered.map((document) => (
          <div
            className={document.path === props.activePath ? 'document-tab active' : 'document-tab'}
            key={document.path}
            role="tab"
            aria-selected={document.path === props.activePath}
            onAuxClick={(event) => {
              if (event.button === 1) props.onClose(document.path);
            }}
          >
            <button className="document-tab-select" onClick={() => props.onSelect(document.path)} title={document.path}>
              <span className="document-tab-name">{document.name}</span>
              {document.dirty && <span className="dirty-indicator" title="Unsaved changes">●</span>}
            </button>
            <button
              className={document.pinned ? 'tab-action pinned' : 'tab-action'}
              aria-label={document.pinned ? 'Unpin tab' : 'Pin tab'}
              title={document.pinned ? 'Unpin' : 'Pin'}
              onClick={() => props.onTogglePin(document.path)}
            >
              <Icon name="pin" size={12} />
            </button>
            <button className="tab-action" aria-label={`Close ${document.name}`} onClick={() => props.onClose(document.path)}>
              <Icon name="close" size={12} />
            </button>
          </div>
        ))}
      </div>
      <div className="editor-breadcrumbs" aria-label="Breadcrumbs">
        <Icon name="file" size={13} />
        {active.path.split('/').map((segment, index, segments) => (
          <span key={`${segment}-${index}`}>
            {index > 0 && <span className="breadcrumb-separator">›</span>}
            <span className={index === segments.length - 1 ? 'breadcrumb-current' : ''}>{segment}</span>
          </span>
        ))}
      </div>
      <div className="monaco-container">
        <Editor
          path={active.path}
          language={languageName(active.language)}
          value={active.content}
          theme={themeNames[props.settings.theme]}
          beforeMount={beforeMount}
          onMount={onMount}
          onChange={(value) => props.onChange(active.path, value ?? '')}
          options={{
            automaticLayout: true,
            fontFamily: props.settings.fontFamily,
            fontSize: props.settings.fontSize,
            tabSize: props.settings.tabSize,
            insertSpaces: true,
            wordWrap: props.settings.wordWrap ? 'on' : 'off',
            minimap: { enabled: true, showSlider: 'mouseover' },
            lineNumbers: 'on',
            glyphMargin: true,
            lineNumbersMinChars: 4,
            folding: true,
            foldingHighlight: true,
            showFoldingControls: 'mouseover',
            renderLineHighlight: 'all',
            matchBrackets: 'always',
            multiCursorModifier: 'alt',
            find: { addExtraSpaceOnTop: false, autoFindInSelection: 'multiline' },
            fixedOverflowWidgets: true,
            scrollBeyondLastLine: false,
            smoothScrolling: true,
            cursorBlinking: 'smooth',
            padding: { top: 8 },
          }}
        />
      </div>
    </section>
  );
}
