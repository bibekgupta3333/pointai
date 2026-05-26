export interface SelectionBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export type AccessibilityEvent =
  | { type: "selection-changed"; pid: number; text: string; bounds: SelectionBounds }
  | { type: "focus-changed"; pid: number; appName: string }
  | { type: "secure-field"; pid: number };

export interface AccessibilityProvider {
  getFrontmostPid(): Promise<number>;
  getSelectedText(pid: number): Promise<string>;
  getSelectionBounds(pid: number): Promise<SelectionBounds>;
  replaceSelectedText(pid: number, text: string): Promise<void>;
  checkTrusted(): Promise<boolean>;
  isSecureField(pid: number): Promise<boolean>;
  startMonitoring(): Promise<void>;
  stopMonitoring(): Promise<void>;
  onEvent(callback: (event: AccessibilityEvent) => void): void;
  removeEventListener(): void;
}

class MacOSAccessibilityProvider implements AccessibilityProvider {
  async getFrontmostPid(): Promise<number> {
    const { exec } = await import("child_process");
    return new Promise((resolve, reject) => {
      exec(`osascript -e 'tell application "System Events" to get unix id of first process whose frontmost is true'`, (err, stdout) => {
        if (err) return reject(err);
        resolve(parseInt(stdout.trim(), 10));
      });
    });
  }

  async getSelectedText(_pid: number): Promise<string> {
    const { exec } = await import("child_process");
    return new Promise((resolve, reject) => {
      exec(`osascript -e 'tell application "System Events" to keystroke "c" using command down' && sleep 0.05`, () => {
        exec(`pbpaste`, (err, stdout) => {
          if (err) return reject(err);
          resolve(stdout.trim());
        });
      });
    });
  }

  async getSelectionBounds(_pid: number): Promise<SelectionBounds> {
    return { x: 0, y: 0, width: 0, height: 0 };
  }

  async replaceSelectedText(_pid: number, text: string): Promise<void> {
    const { exec } = await import("child_process");
    const escaped = text.replace(/"/g, '\\"');
    return new Promise((resolve, reject) => {
      exec(`echo "${escaped}" | pbcopy && osascript -e 'tell application "System Events" to keystroke "v" using command down'`, (err) => {
        if (err) return reject(err);
        resolve();
      });
    });
  }

  async checkTrusted(): Promise<boolean> {
    const { exec } = await import("child_process");
    return new Promise((resolve) => {
      exec(`osascript -e 'tell application "System Events" to get UI elements enabled'`, (err, stdout) => {
        if (err) return resolve(false);
        resolve(stdout.trim() === "true");
      });
    });
  }

  async isSecureField(_pid: number): Promise<boolean> {
    return false;
  }

  async startMonitoring(): Promise<void> {
    // macOS monitoring via polling - Phase 3 enhancement
  }

  async stopMonitoring(): Promise<void> {
    // noop
  }

  private eventCallback: ((event: AccessibilityEvent) => void) | null = null;

  onEvent(callback: (event: AccessibilityEvent) => void): void {
    this.eventCallback = callback;
  }

  removeEventListener(): void {
    this.eventCallback = null;
  }
}

class LinuxAccessibilityProvider implements AccessibilityProvider {
  async getFrontmostPid(): Promise<number> {
    const { exec } = await import("child_process");
    return new Promise((resolve, reject) => {
      exec(`xdotool getactivewindow getwindowpid`, (err, stdout) => {
        if (err) return reject(err);
        resolve(parseInt(stdout.trim(), 10));
      });
    });
  }

  async getSelectedText(_pid: number): Promise<string> {
    const { exec } = await import("child_process");
    return new Promise((resolve, reject) => {
      exec(`xclip -o -selection primary 2>/dev/null || xclip -o -selection clipboard 2>/dev/null || echo ""`, (err, stdout) => {
        if (err) return reject(err);
        resolve(stdout.trim());
      });
    });
  }

  async getSelectionBounds(_pid: number): Promise<SelectionBounds> {
    return { x: 0, y: 0, width: 0, height: 0 };
  }

  async replaceSelectedText(_pid: number, text: string): Promise<void> {
    const { exec } = await import("child_process");
    const escaped = text.replace(/"/g, '\\"');
    return new Promise((resolve, reject) => {
      exec(`echo "${escaped}" | xclip -selection clipboard && xdotool key ctrl+v`, (err) => {
        if (err) return reject(err);
        resolve();
      });
    });
  }

  async checkTrusted(): Promise<boolean> {
    return true;
  }

  async isSecureField(_pid: number): Promise<boolean> {
    return false;
  }

  async startMonitoring(): Promise<void> { }
  async stopMonitoring(): Promise<void> { }

  onEvent(_callback: (event: AccessibilityEvent) => void): void { }
  removeEventListener(): void { }
}

class WindowsAccessibilityProvider implements AccessibilityProvider {
  async getFrontmostPid(): Promise<number> {
    return 0;
  }

  async getSelectedText(_pid: number): Promise<string> {
    return "";
  }

  async getSelectionBounds(_pid: number): Promise<SelectionBounds> {
    return { x: 0, y: 0, width: 0, height: 0 };
  }

  async replaceSelectedText(_pid: number, _text: string): Promise<void> { }

  async checkTrusted(): Promise<boolean> {
    return false;
  }

  async isSecureField(_pid: number): Promise<boolean> {
    return false;
  }

  async startMonitoring(): Promise<void> { }
  async stopMonitoring(): Promise<void> { }

  onEvent(_callback: (event: AccessibilityEvent) => void): void { }
  removeEventListener(): void { }
}

export class MockAccessibilityProvider implements AccessibilityProvider {
  async getFrontmostPid(): Promise<number> {
    return 12345;
  }

  async getSelectedText(_pid: number): Promise<string> {
    return "mock selected text";
  }

  async getSelectionBounds(_pid: number): Promise<SelectionBounds> {
    return { x: 100, y: 200, width: 300, height: 20 };
  }

  async replaceSelectedText(_pid: number, _text: string): Promise<void> { }

  async checkTrusted(): Promise<boolean> {
    return true;
  }

  async isSecureField(_pid: number): Promise<boolean> {
    return false;
  }

  async startMonitoring(): Promise<void> { }
  async stopMonitoring(): Promise<void> { }

  onEvent(_callback: (event: AccessibilityEvent) => void): void { }
  removeEventListener(): void { }
}

export function createAccessibilityProvider(): AccessibilityProvider {
  if (process.env.NODE_ENV === "test" || process.env.MOCK_ACCESSIBILITY === "1") {
    return new MockAccessibilityProvider();
  }
  switch (process.platform) {
    case "darwin":
      return new MacOSAccessibilityProvider();
    case "linux":
      return new LinuxAccessibilityProvider();
    case "win32":
      return new WindowsAccessibilityProvider();
    default:
      return new MockAccessibilityProvider();
  }
}
