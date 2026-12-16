import { BookOpen, Mic, PenTool, Settings2 } from "lucide-react";
import { useState } from "react";
import { toast } from "../ui/Toast";
import "./ext.css";
import { Reader } from "./Reader";
import { SpeakingCoach } from "./SpeakingCoach";
import { AI_PRESETS, loadAiConfig, saveAiConfig, type AiConfig } from "./storage";
import { WritingCoach } from "./WritingCoach";

type StudioTab = "reader" | "writing" | "speaking";

export function Studio() {
  const [tab, setTab] = useState<StudioTab>("reader");
  const [aiConfig, setAiConfig] = useState<AiConfig>(() => loadAiConfig());
  const [showAiSettings, setShowAiSettings] = useState(false);

  const updateAi = (patch: Partial<AiConfig>) => {
    const next = { ...aiConfig, ...patch };
    setAiConfig(next);
    saveAiConfig(next);
  };

  return (
    <div className="page studio-page">
      <div className="studio-top">
        <header className="page-head" style={{ marginBottom: 0 }}>
          <p className="eyebrow">进阶工具</p>
          <h1 className="display">阅读与 AI 陪练</h1>
        </header>

        <div className="studio-tabs">
          <button className={`studio-tab ${tab === "reader" ? "is-on" : ""}`} onClick={() => setTab("reader")}>
            <BookOpen size={16} /> 原版书阅读
          </button>
          <button className={`studio-tab ${tab === "writing" ? "is-on" : ""}`} onClick={() => setTab("writing")}>
            <PenTool size={16} /> AI 雅思写作
          </button>
          <button className={`studio-tab ${tab === "speaking" ? "is-on" : ""}`} onClick={() => setTab("speaking")}>
            <Mic size={16} /> AI 雅思口语
          </button>
          <button
            className={`studio-tab ${showAiSettings ? "is-on" : ""}`}
            onClick={() => setShowAiSettings((v) => !v)}
          >
            <Settings2 size={16} /> AI 模型设置
            {aiConfig.apiKey.trim() ? <span className="ext-badge is-sage">已配置</span> : <span className="ext-badge is-gold">未配 Key</span>}
          </button>
        </div>
      </div>

      {showAiSettings && (
        <section className="ext-card ext-stack">
          <div className="ext-between">
            <h3 className="eyebrow" style={{ margin: 0 }}>
              自带 API Key（BYOK · 仅保存在本机浏览器）
            </h3>
            <div className="ext-row">
              {AI_PRESETS.map((p) => (
                <button
                  key={p.label}
                  type="button"
                  className="btn btn-ghost"
                  style={{ padding: "5px 10px", fontSize: 12.5 }}
                  onClick={() => {
                    updateAi({ provider: p.provider, baseUrl: p.baseUrl, model: p.model });
                    toast(`已切换预设：${p.label}`);
                  }}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          <div className="ext-grid-2">
            <label className="ext-label">
              <strong>接口类型</strong>
              <select
                className="ext-select"
                value={aiConfig.provider}
                onChange={(e) => updateAi({ provider: e.target.value as AiConfig["provider"] })}
              >
                <option value="openai-compat">OpenAI 兼容（DeepSeek / OpenAI / 硅基流动等）</option>
                <option value="gemini">Google Gemini 原生接口</option>
              </select>
            </label>
            <label className="ext-label">
              <strong>模型名称</strong>
              <input
                className="ext-input"
                placeholder="deepseek-chat / gemini-2.5-flash / gpt-4o-mini"
                value={aiConfig.model}
                onChange={(e) => updateAi({ model: e.target.value })}
              />
            </label>
            <label className="ext-label">
              <strong>API Base URL</strong>
              <input
                className="ext-input"
                placeholder="https://api.deepseek.com/v1"
                value={aiConfig.baseUrl}
                onChange={(e) => updateAi({ baseUrl: e.target.value })}
              />
            </label>
            <label className="ext-label">
              <strong>API Key</strong>
              <input
                type="password"
                className="ext-input"
                placeholder="sk-... 或 AIza..."
                value={aiConfig.apiKey}
                onChange={(e) => updateAi({ apiKey: e.target.value })}
              />
            </label>
          </div>
          <p className="ext-note">你的 API Key 仅存储在本地设备，请求直接发往你选择的服务商，不经过任何第三方中转。</p>
        </section>
      )}

      {tab === "reader" && <Reader />}
      {tab === "writing" && <WritingCoach aiConfig={aiConfig} onOpenSettings={() => setShowAiSettings(true)} />}
      {tab === "speaking" && <SpeakingCoach aiConfig={aiConfig} onOpenSettings={() => setShowAiSettings(true)} />}
    </div>
  );
}
