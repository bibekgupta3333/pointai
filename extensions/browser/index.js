import { execSync } from "child_process";
import { createServer } from "../../mcp/mcp-utils.js";

const TOOLS = [
  {
    name: "get_current_url",
    description: "Get the URL of the active browser tab (uses AppleScript for Safari/Chrome)",
    parameters: {}
  },
  {
    name: "open_url",
    description: "Open a URL in the default browser",
    parameters: {
      url: { type: "string", description: "URL to open", required: true }
    }
  },
  {
    name: "get_page_text",
    description: "Get the visible text content of the active browser tab",
    parameters: {
      browser: { type: "string", description: "Browser: 'safari' or 'chrome'", default: "chrome" }
    }
  },
  {
    name: "execute_javascript",
    description: "Execute JavaScript in the active browser tab and return the result",
    parameters: {
      code: { type: "string", description: "JavaScript code to execute", required: true },
      browser: { type: "string", description: "Browser: 'safari' or 'chrome'", default: "chrome" }
    }
  }
];

function osa(script) {
  return execSync(`osascript -e ${JSON.stringify(script)}`, { encoding: "utf-8", timeout: 5000 }).trim();
}

const handlers = {
  get_current_url: async () => {
    let url = "";
    try { url = osa(`tell application "Google Chrome" to return URL of active tab of front window`); }
    catch { try { url = osa(`tell application "Safari" to return URL of current tab of front window`); } catch { url = "unknown"; } }
    return { content: [{ type: "text", text: JSON.stringify({ url }) }] };
  },
  open_url: async ({ url }) => {
    execSync(`open ${JSON.stringify(url)}`, { timeout: 5000 });
    return { content: [{ type: "text", text: JSON.stringify({ opened: url }) }] };
  },
  get_page_text: async ({ browser = "chrome" } = {}) => {
    let code;
    if (browser === "safari") {
      code = `tell application "Safari" to return text of current tab of front window`;
    } else {
      code = `tell application "Google Chrome" to return execute active tab of front window javascript "document.body.innerText"`;
    }
    const text = osa(code);
    return { content: [{ type: "text", text: JSON.stringify({ text: text.slice(0, 10000) }) }] };
  },
  execute_javascript: async ({ code, browser = "chrome" } = {}) => {
    let script;
    if (browser === "safari") {
      script = `tell application "Safari" to return do JavaScript ${JSON.stringify(code)} in current tab of front window`;
    } else {
      script = `tell application "Google Chrome" to return execute active tab of front window javascript ${JSON.stringify(code)}`;
    }
    const result = osa(script);
    return { content: [{ type: "text", text: JSON.stringify({ result }) }] };
  }
};

createServer(TOOLS, handlers);
