import { createInterface } from "readline";

function formatParameters(params) {
  if (!params || Object.keys(params).length === 0) return { type: "object", properties: {} };
  const properties = {};
  const required = [];
  for (const [key, val] of Object.entries(params)) {
    properties[key] = { type: val.type || "string", description: val.description || "" };
    if (!val.default && val.required !== false) required.push(key);
  }
  return { type: "object", properties, required };
}

export function createServer(tools, handlers) {
  const toolList = tools.map(t => ({
    name: t.name,
    description: t.description,
    inputSchema: formatParameters(t.parameters)
  }));

  const rl = createInterface({ input: process.stdin });
  let buffer = "";

  rl.on("line", (line) => {
    buffer += line;
    try {
      const msg = JSON.parse(buffer);
      buffer = "";
      handleMessage(msg);
    } catch {
      buffer += "\n";
    }
  });

  async function handleMessage(msg) {
    const { id, method, params } = msg;

    if (method === "tools/list") {
      send(id, { tools: toolList });
    } else if (method === "tools/call") {
      const { name, arguments: args } = params;
      const handler = handlers[name];
      if (!handler) {
        sendError(id, -32601, `Tool not found: ${name}`);
        return;
      }
      try {
        const result = await handler(args || {});
        send(id, result);
      } catch (err) {
        sendError(id, -32603, err.message);
      }
    } else if (method === "initialize") {
      send(id, {
        protocolVersion: "2024-11-05",
        capabilities: { tools: {} },
        serverInfo: { name: "pointer-mcp", version: "0.1.0" }
      });
    } else if (method === "notifications/initialized") {
      // noop
    } else {
      sendError(id, -32601, `Method not found: ${method}`);
    }
  }

  function send(id, result) {
    const res = { jsonrpc: "2.0", id, result };
    process.stdout.write(JSON.stringify(res) + "\n");
  }

  function sendError(id, code, message) {
    const res = { jsonrpc: "2.0", id, error: { code, message } };
    process.stdout.write(JSON.stringify(res) + "\n");
  }
}
