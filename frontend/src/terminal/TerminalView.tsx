import { useEffect, useRef } from 'react';
import { FitAddon } from '@xterm/addon-fit';
import { Terminal, type ITheme } from '@xterm/xterm';
import '@xterm/xterm/css/xterm.css';
import type { TerminalTab, Theme } from '../state/types';

interface TerminalViewProps {
  tab: TerminalTab;
  fontFamily: string;
  fontSize: number;
  theme: Theme;
  focusRequest: number;
  onWrite: (id: string, data: string) => Promise<void>;
  onResize: (id: string, cols: number, rows: number) => Promise<void>;
}

function decodeOutput(data: string): Uint8Array {
  const binary = atob(data);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

function terminalTheme(): ITheme {
  const styles = getComputedStyle(document.documentElement);
  const color = (name: string) => styles.getPropertyValue(name).trim();
  return {
    background: color('--editor'),
    foreground: color('--text'),
    cursor: color('--accent-text'),
    cursorAccent: color('--editor'),
    selectionBackground: color('--selection'),
    black: '#000000',
    red: '#cd3131',
    green: '#0dbc79',
    yellow: '#e5e510',
    blue: '#2472c8',
    magenta: '#bc3fbc',
    cyan: '#11a8cd',
    white: '#e5e5e5',
    brightBlack: '#666666',
    brightRed: '#f14c4c',
    brightGreen: '#23d18b',
    brightYellow: '#f5f543',
    brightBlue: '#3b8eea',
    brightMagenta: '#d670d6',
    brightCyan: '#29b8db',
    brightWhite: '#ffffff',
  };
}

export function TerminalView(props: TerminalViewProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const terminalRef = useRef<Terminal | null>(null);
  const fitRef = useRef<FitAddon | null>(null);
  const lastOutputId = useRef(0);
  const latest = useRef(props);
  latest.current = props;

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const terminal = new Terminal({
      cursorBlink: true,
      fontFamily: `${latest.current.fontFamily}, Consolas, monospace`,
      fontSize: latest.current.fontSize,
      scrollback: 5000,
      theme: terminalTheme(),
    });
    const fit = new FitAddon();
    terminal.loadAddon(fit);
    terminal.open(container);
    terminalRef.current = terminal;
    fitRef.current = fit;
    lastOutputId.current = 0;
    const dataSubscription = terminal.onData((data) => {
      void latest.current.onWrite(latest.current.tab.session.id, data);
    });
    const resizeSubscription = terminal.onResize(({ cols, rows }) => {
      void latest.current.onResize(latest.current.tab.session.id, cols, rows);
    });
    let resizeTimer: number | undefined;
    const observer = new ResizeObserver(() => {
      if (resizeTimer) window.clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(() => fit.fit(), 80);
    });
    observer.observe(container);
    fit.fit();
    terminal.focus();
    return () => {
      observer.disconnect();
      if (resizeTimer) window.clearTimeout(resizeTimer);
      dataSubscription.dispose();
      resizeSubscription.dispose();
      terminal.dispose();
      terminalRef.current = null;
      fitRef.current = null;
    };
  }, [props.tab.session.id]);

  useEffect(() => {
    const terminal = terminalRef.current;
    if (!terminal) return;
    const pending = props.tab.output.filter((chunk) => chunk.id > lastOutputId.current);
    pending.forEach((chunk) => terminal.write(decodeOutput(chunk.data)));
    if (pending.length > 0) lastOutputId.current = pending[pending.length - 1].id;
  }, [props.tab.output, props.tab.session.id]);

  useEffect(() => {
    const terminal = terminalRef.current;
    if (!terminal) return;
    terminal.options.disableStdin = props.tab.status !== 'running';
  }, [props.tab.status, props.tab.session.id]);

  useEffect(() => {
    const terminal = terminalRef.current;
    if (!terminal) return;
    terminal.options.theme = terminalTheme();
    terminal.options.fontFamily = `${props.fontFamily}, Consolas, monospace`;
    terminal.options.fontSize = props.fontSize;
    fitRef.current?.fit();
  }, [props.theme, props.fontFamily, props.fontSize, props.tab.session.id]);

  useEffect(() => {
    if (props.focusRequest > 0) terminalRef.current?.focus();
  }, [props.focusRequest, props.tab.session.id]);

  return (
    <div
      ref={containerRef}
      className="terminal-view"
      role="region"
      aria-label={`${props.tab.session.shell} terminal ${props.tab.session.pid}`}
      data-terminal-id={props.tab.session.id}
      data-terminal-status={props.tab.status}
    />
  );
}
