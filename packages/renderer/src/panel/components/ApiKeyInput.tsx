import { useCallback, useEffect, useState } from "react";

interface ApiKeyInputProps {
  providerId: string;
}

export function ApiKeyInput({ providerId }: ApiKeyInputProps) {
  const [key, setKey] = useState("");
  const [masked, setMasked] = useState("");
  const [status, setStatus] = useState<"set" | "env" | "none">("none");
  const [show, setShow] = useState(false);
  const [saving, setSaving] = useState(false);

  const api = window.electronAPI!;

  useEffect(() => {
    api.getCredentialStatus(providerId)
      .then((s: string) => setStatus(s as "set" | "env" | "none"))
      .catch(() => {});
    api.getMaskedCredential(providerId)
      .then((m) => setMasked(m ?? ""))
      .catch(() => {});
  }, [providerId, api]);

  const handleSave = useCallback(async () => {
    if (!key.trim()) return;
    setSaving(true);
    try {
      await api.setCredential(providerId, key.trim());
      setStatus("set");
      setKey("");
      const m = await api.getMaskedCredential(providerId);
      setMasked(m ?? "");
    } catch (e) {
      console.error("[pointer] save credential failed", e);
    }
    setSaving(false);
  }, [providerId, key, api]);

  const handleDelete = useCallback(async () => {
    try {
      await api.deleteCredential(providerId);
      setStatus("none");
      setMasked("");
      setKey("");
    } catch (e) {
      console.error("[pointer] delete credential failed", e);
    }
  }, [providerId, api]);

  return (
    <div className="api-key-input">
      <div className="api-key-input__header">
        <label className="api-key-input__label">API Key</label>
        {status === "env" && <span className="api-key-input__badge">Found in env</span>}
        {status === "set" && <span className="api-key-input__badge">Saved</span>}
      </div>

      {status !== "none" && masked ? (
        <div className="api-key-input__saved">
          <code className="api-key-input__masked">{masked}</code>
          <button className="api-key-input__action" onClick={handleDelete} type="button">Remove</button>
        </div>
      ) : null}

      <div className="api-key-input__field">
        <input
          className="api-key-input__input"
          type={show ? "text" : "password"}
          value={key}
          onChange={(e) => setKey(e.target.value)}
          placeholder={status === "none" ? "Enter API key..." : "Change API key..."}
          aria-label={`API key for ${providerId}`}
        />
        <button
          className="api-key-input__toggle"
          onClick={() => setShow(!show)}
          type="button"
          aria-label={show ? "Hide key" : "Show key"}
        >
          {show ? "Hide" : "Show"}
        </button>
        <button
          className="api-key-input__save"
          onClick={handleSave}
          disabled={!key.trim() || saving}
          type="button"
        >
          {saving ? "..." : "Save"}
        </button>
      </div>
    </div>
  );
}
