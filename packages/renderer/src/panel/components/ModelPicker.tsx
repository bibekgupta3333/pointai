import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";

interface ModelInfo {
  id: string;
  label: string;
  contextWindow: number;
  supportsAgent: boolean;
}

interface ModelPickerProps {
  providerId: string;
}

export function ModelPicker({ providerId }: ModelPickerProps) {
  const [models, setModels] = useState<ModelInfo[]>([]);
  const [selected, setSelected] = useState("");

  useEffect(() => {
    invoke<ModelInfo[]>("get_provider_models", { providerId })
      .then(setModels)
      .catch(() => {});
  }, [providerId]);

  const currentModel = selected || (models.length > 0 ? models[0].id : "");

  const handleChange = (modelId: string) => {
    setSelected(modelId);
    invoke("set_model", { providerId, modelId }).catch(() => {});
  };

  if (models.length === 0) return null;

  return (
    <div className="model-picker">
      <label className="model-picker__label">Model</label>
      <div className="model-picker__list">
        {models.map((m) => (
          <button
            key={m.id}
            className={`model-picker__item ${m.id === currentModel ? "active" : ""}`}
            onClick={() => handleChange(m.id)}
            type="button"
            title={`Context: ${(m.contextWindow / 1000).toFixed(0)}K tokens`}
          >
            <span className="model-picker__radio" />
            <span className="model-picker__name">{m.label}</span>
            {m.supportsAgent && <span className="model-picker__tag">Agent</span>}
          </button>
        ))}
      </div>
    </div>
  );
}
