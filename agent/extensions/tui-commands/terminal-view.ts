import type { Theme } from "@earendil-works/pi-coding-agent";
import {
  CURSOR_MARKER,
  truncateToWidth,
  visibleWidth,
} from "@earendil-works/pi-tui";
import { Editor, Input, Key, matchesKey } from "@earendil-works/pi-tui";
import type { EditorTheme } from "@earendil-works/pi-tui";
import type { Component, Focusable, TUI, TuiMouseEvent, TuiMouseEventResult } from "@earendil-works/pi-tui";
import type { IPty } from "node-pty";
import type { Terminal } from "@xterm/headless";

export interface TerminalAnnotationLocation { file?: string; line?: number; }

type AnnotationForm = { location: Input; comment: Editor; active: "location" | "comment"; anchorRow: number };

type BufferLine = NonNullable<ReturnType<Terminal["buffer"]["active"]["getLine"]>>;
type BufferCell = NonNullable<ReturnType<BufferLine["getCell"]>>;

function sgr(cell: BufferCell | undefined): string {
  if (!cell) return "0";
  const codes = ["0"];
  if (cell.isBold()) codes.push("1");
  if (cell.isDim()) codes.push("2");
  if (cell.isItalic()) codes.push("3");
  if (cell.isUnderline()) codes.push("4");
  if (cell.isBlink()) codes.push("5");
  if (cell.isInverse()) codes.push("7");
  if (cell.isInvisible()) codes.push("8");
  if (cell.isStrikethrough()) codes.push("9");
  if (cell.isOverline()) codes.push("53");
  const color = (foreground: boolean) => {
    const prefix = foreground ? 38 : 48;
    const isRgb = foreground ? cell.isFgRGB() : cell.isBgRGB();
    const isPalette = foreground ? cell.isFgPalette() : cell.isBgPalette();
    const value = foreground ? cell.getFgColor() : cell.getBgColor();
    if (isRgb) return `${prefix};2;${(value >> 16) & 255};${(value >> 8) & 255};${value & 255}`;
    if (isPalette) return `${prefix};5;${value}`;
    return foreground ? "39" : "49";
  };
  codes.push(color(true), color(false));
  return codes.join(";");
}

export function renderTerminalRow(
  terminal: Terminal,
  row: number,
  cols: number,
  cursor = false,
): string {
  const buffer = terminal.buffer.active;
  const line = buffer.getLine(buffer.viewportY + row);
  const cell = buffer.getNullCell();
  let result = "";
  let previousStyle = "";
  for (let x = 0; x < cols; x++) {
    if (cursor && buffer.cursorY === row && buffer.cursorX === x) result += CURSOR_MARKER;
    const current = line?.getCell(x, cell) ?? cell;
    if (current.getWidth() === 0) continue;
    const style = sgr(line ? current : undefined);
    if (style !== previousStyle) {
      result += `\x1b[${style}m`;
      previousStyle = style;
    }
    result += current.getChars() || " ";
  }
  if (cursor && buffer.cursorY === row && buffer.cursorX >= cols) result += CURSOR_MARKER;
  return result + "\x1b[0m";
}

/** Most common terminal background, excluding the highlighted cursor line. */
export function terminalBackground(terminal: Terminal): string {
  const buffer = terminal.buffer.active;
  const counts = new Map<string, number>();
  for (let y = 0; y < terminal.rows; y++) {
    if (y === buffer.cursorY) continue;
    const line = buffer.getLine(buffer.viewportY + y);
    for (const x of [0, Math.floor(terminal.cols / 2), terminal.cols - 1]) {
      const cell = line?.getCell(x);
      if (!cell) continue;
      const color = cell.getBgColor();
      const code = cell.isBgRGB() ? "48;2;" + ((color >> 16) & 255) + ";" + ((color >> 8) & 255) + ";" + (color & 255)
        : cell.isBgPalette() ? "48;5;" + color : "49";
      counts.set(code, (counts.get(code) ?? 0) + 1);
    }
  }
  const code = [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "49";
  return "\x1b[" + code + "m";
}

export class TerminalOverlay implements Component, Focusable {
  focused = false;
  private readonly tui: TUI;
  private readonly theme: Theme;
  private readonly name: string;
  private readonly terminal: Terminal;
  private readonly pty: IPty;
  private readonly onQuit: () => void;
  private readonly onAnnotate?: () => Promise<TerminalAnnotationLocation>;
  private readonly onSaveAnnotation?: (file: string | undefined, line: number | undefined, comment: string) => void;
  private annotateArmed = false;
  private annotationForm?: AnnotationForm;
  private annotationButtons?: { y: number; saveStart: number; cancelStart: number; end: number };

  constructor(tui: TUI, theme: Theme, name: string, terminal: Terminal, pty: IPty, onQuit: () => void, onAnnotate?: () => Promise<TerminalAnnotationLocation>, onSaveAnnotation?: (file: string | undefined, line: number | undefined, comment: string) => void) {
    this.tui = tui;
    this.theme = theme;
    this.name = name;
    this.terminal = terminal;
    this.pty = pty;
    this.onQuit = onQuit;
    this.onAnnotate = onAnnotate;
    this.onSaveAnnotation = onSaveAnnotation;
  }

  render(width: number): string[] {
    const columns = Math.max(1, width - 2);
    const rows = Math.max(1, (this.tui.terminal.rows || 24) - 2);
    if (this.terminal.cols !== columns || this.terminal.rows !== rows) {
      this.terminal.resize(columns, rows);
      this.pty.resize(columns, rows);


    }

    const title = truncateToWidth(` Pi · /${this.name} `, Math.max(0, width - 3));
    const footer = truncateToWidth(this.onAnnotate ? " Ctrl+G then C: annotate · Ctrl+Q: stop " : " Ctrl+Q to stop and return to Pi ", Math.max(0, width - 3));
    const topFill = Math.max(0, width - visibleWidth(title) - 3);
    const bottomFill = Math.max(0, width - visibleWidth(footer) - 3);
    const top = `╭─${title}${"─".repeat(topFill)}╮`;
    const bottom = `╰─${footer}${"─".repeat(bottomFill)}╯`;
    const lines = [this.theme.fg("borderAccent", top)];
    for (let row = 0; row < rows; row++) {
      lines.push(
        this.theme.fg("borderAccent", "│") +
          renderTerminalRow(this.terminal, row, columns, this.focused && !this.annotationForm) +
          this.theme.fg("borderAccent", "│"),
      );
    }
    lines.push(this.theme.fg("borderAccent", bottom));
    if (this.annotationForm) this.renderAnnotationForm(lines, width);
    return lines;
  }

  handleInput(data: string): void {
    if (this.annotationForm) {
      this.handleAnnotationInput(data);
      return;
    }
    if (data.includes("\x11") || /\x1b\[113;5(?::\d+)?u/.test(data)) {
      this.onQuit();
      return;
    }
    if (this.annotateArmed) {
      this.annotateArmed = false;
      if (data === "c" || data === "C" || /\x1b\[(?:67|99);(?:1|2)u/.test(data)) {
        void this.openAnnotationForm();
        return;
      }
      this.pty.write("\x07" + data);
      return;
    }
    if (this.onAnnotate && (data === "\x07" || data === "\x1b[103;5u")) {
      this.annotateArmed = true;
      return;
    }
    // Pi's enhanced keyboard protocol can report arrows as CSI-u or CSI
    // modifier sequences. Child shells expect the terminal's legacy arrow
    // encoding instead (CSI, or SS3 in application-cursor mode).
    const kittyArrow = data.match(/^\x1b\[(5735[0-3]);(?:\d+)(?::\d+)?u$/);
    const csiArrow = data.match(/^\x1b\[(?:1;\d+(?::\d+)?)?([ABCD])$/);
    const arrowCode = kittyArrow
      ? ({ "57350": "D", "57351": "C", "57352": "A", "57353": "B" } as const)[kittyArrow[1] as "57350" | "57351" | "57352" | "57353"]
      : csiArrow?.[1];
    this.pty.write(arrowCode
      ? `${this.terminal.modes.applicationCursorKeysMode ? "\x1bO" : "\x1b["}${arrowCode}`
      : data);
  }

  private async openAnnotationForm(): Promise<void> {
    const anchorRow = this.terminal.buffer.active.cursorY;
    const location = await this.onAnnotate?.();
    if (!this.onSaveAnnotation) return;
    const field = new Input({ placeholder: "reference or path:line (optional)" });
    if (location?.file) field.setValue(location.line ? `${location.file}:${location.line}` : location.file);
    const editorTheme: EditorTheme = {
      borderColor: (value) => this.theme.fg("warning", value),
      selectList: {
        selectedPrefix: (value) => this.theme.fg("accent", value),
        selectedText: (value) => this.theme.fg("accent", value),
        description: (value) => this.theme.fg("muted", value),
        scrollInfo: (value) => this.theme.fg("dim", value),
        noMatch: (value) => this.theme.fg("warning", value),
      },
    };
    const comment = new Editor(this.tui, editorTheme);
    comment.disableSubmit = true;
    this.annotationForm = { location: field, comment, active: location?.file ? "comment" : "location", anchorRow };
    this.tui.requestRender();
  }

  private handleAnnotationInput(data: string): void {
    const form = this.annotationForm!;
    if (matchesKey(data, Key.escape) || matchesKey(data, "ctrl+q")) {
      this.annotationForm = undefined;
      this.tui.requestRender();
      return;
    }
    if (matchesKey(data, "ctrl+s")) {
      const match = form.location.getValue().trim().match(/^(.*?)(?::(\d+))?$/);
      const comment = form.comment.getText().trim();
      if (comment) this.onSaveAnnotation?.(match?.[1] || undefined, match?.[2] ? Number(match[2]) : undefined, comment);
      this.annotationForm = undefined;
      this.tui.requestRender();
      return;
    }
    if (matchesKey(data, Key.tab)) {
      form.active = form.active === "location" ? "comment" : "location";
      this.tui.requestRender();
      return;
    }
    if (form.active === "location" && matchesKey(data, Key.enter)) {
      form.active = "comment";
      this.tui.requestRender();
      return;
    }
    (form.active === "location" ? form.location : form.comment).handleInput(data);
    this.tui.requestRender();
  }

  private renderAnnotationForm(lines: string[], width: number): void {
    const form = this.annotationForm!;

    const contentWidth = Math.max(1, width - 2);
    const indent = Math.min(3, Math.max(0, contentWidth - 10));
    const boxWidth = Math.max(4, contentWidth - indent - 1);
    const innerWidth = Math.max(1, boxWidth - 2);
    const border = (value: string) => this.theme.fg("warning", value);
    const location = form.location.getValue().trim();
    const parsedLocation = location.match(/^(.*?)(?::(\d+))?$/);
    const filename = parsedLocation?.[1]?.split(/[\\/]/).pop();
    const heading = " Draft note" + (filename ? " - " + filename + (parsedLocation?.[2] ? " R" + parsedLocation[2] : "") : " - session note") + " ";
    const caption = truncateToWidth(heading, Math.max(0, boxWidth - 4));
    const top = border("╭─") + this.theme.fg("text", caption) +
      border("─".repeat(Math.max(0, boxWidth - 3 - visibleWidth(caption))) + "╮");
    const framed = (content: string) => {
      const clipped = truncateToWidth(content, innerWidth);
      return border("│") + clipped + " ".repeat(Math.max(0, innerWidth - visibleWidth(clipped))) + border("│");
    };

    form.location.focused = form.active === "location";
    form.comment.focused = form.active === "comment";
    // Editor supplies its own horizontal rules; the draft has one outer border.
    const editorLines = form.comment.render(innerWidth).slice(1, -1);
    const draft = editorLines.length ? editorLines : [""];
    const box = [
      top,
      framed(""),
      ...(form.active === "location"
        ? [framed(form.location.render(innerWidth)[0] ?? "")]
        : draft.map((row) => framed(row))),
      framed(""),
      border("╰" + "─".repeat(Math.max(0, boxWidth - 2)) + "╯"),
    ];
    const save = " Save (^S) ";
    const cancel = " Cancel (Esc) ";
    const buttonWidth = visibleWidth(save) + visibleWidth(cancel) + 3;
    const buttons = [
      border("│") + this.theme.fg("text", save) + border("│") + this.theme.fg("text", cancel) + border("│"),
      border("╰" + "─".repeat(visibleWidth(save)) + "┴" + "─".repeat(visibleWidth(cancel)) + "╯"),
    ];
    const background = terminalBackground(this.terminal);
    const renderBoxRow = (row: string) => {
      const content = " ".repeat(indent) + row;
      const clipped = truncateToWidth(content, contentWidth);
      const fill = (clipped + " ".repeat(Math.max(0, contentWidth - visibleWidth(clipped))))
        .replace(/\x1b\[(?:0|49)m/g, (reset) => reset + background);
      return this.theme.fg("borderAccent", "│") + background + fill + "\x1b[49m" + this.theme.fg("borderAccent", "│");
    };
    for (const button of buttons) box.push(" ".repeat(Math.max(0, boxWidth - buttonWidth)) + button);
    const panel = box.map(renderBoxRow);
    const available = lines.length - 2;
    const shown = panel.slice(0, Math.max(0, available - 1));
    const anchor = Math.max(0, Math.min(form.anchorRow, available - 1));
    // Keep the selected row visible near the bottom by moving earlier rows out.
    const body = lines.slice(1, -1);
    body.splice(anchor + 1, 0, ...shown);
    const removeBefore = Math.max(0, anchor + 1 + shown.length - available);
    body.splice(0, removeBefore);
    body.length = Math.min(body.length, available);
    lines.splice(1, available, ...body);
    const buttonIndex = box.length - 2;
    const panelStart = anchor + 2 - removeBefore;
    const saveStart = 1 + indent + Math.max(0, boxWidth - buttonWidth);
    this.annotationButtons = buttonIndex < shown.length
      ? { y: panelStart + buttonIndex, saveStart, cancelStart: saveStart + 1 + visibleWidth(save), end: saveStart + buttonWidth }
      : undefined;
  }

  handleMouse(event: TuiMouseEvent): TuiMouseEventResult | undefined {
    if (this.annotationForm) {
      const buttons = this.annotationButtons;
      if (buttons && event.type === "press" && event.button === "left" && event.y === buttons.y) {
        if (event.x >= buttons.saveStart && event.x < buttons.cancelStart) this.handleAnnotationInput("\x13");
        else if (event.x >= buttons.cancelStart && event.x < buttons.end) this.handleAnnotationInput("\x1b");
      }
      return { handled: true, focus: true };
    }
    if (event.type === "wheel" && this.terminal.modes.mouseTrackingMode === "none") {
      this.terminal.scrollLines(event.wheelDelta && event.wheelDelta < 0 ? -3 : 3);
      this.tui.requestRender();
      return { handled: true, focus: true };
    }
    const mode = this.terminal.modes.mouseTrackingMode;
    if (mode === "none" || event.x < 1 || event.x >= event.width - 1 || event.y < 1 || event.y >= event.height - 1) {
      return;
    }
    if (event.type === "click") return;

    let button: number;
    if (event.type === "wheel") {
      button = event.wheelDelta && event.wheelDelta < 0 ? 64 : 65;
    } else {
      if (event.type === "move" && mode !== "any") return;
      if (event.type === "drag" && mode !== "drag" && mode !== "any") return;
      if (event.type === "release" && mode === "x10") return;
      button = { left: 0, middle: 1, right: 2, none: 3 }[event.button];
      if (event.type === "move" || event.type === "drag") button += 32;
    }
    if (event.shift) button += 4;
    if (event.alt) button += 8;
    if (event.ctrl) button += 16;
    const release = event.type === "release";
    this.pty.write(`\x1b[<${button};${event.x};${event.y}${release ? "m" : "M"}`);
    return { handled: true, focus: true };
  }

  invalidate(): void {}
}
