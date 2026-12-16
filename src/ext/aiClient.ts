import type { AiConfig } from "./storage";

export interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export async function callAi(
  cfg: AiConfig,
  messages: ChatMessage[],
  opts?: { temperature?: number; jsonMode?: boolean },
): Promise<string> {
  const apiKey = cfg.apiKey.trim();
  if (!apiKey) {
    throw new Error("请先在上方「AI 模型设置」中填写你的 API Key（支持 DeepSeek / Gemini / OpenAI 等）。");
  }
  const model = cfg.model.trim();
  if (!model) {
    throw new Error("请填写模型名称（例如 deepseek-chat、gemini-2.5-flash、gpt-4o-mini）。");
  }

  if (cfg.provider === "gemini") {
    const base = (cfg.baseUrl || "https://generativelanguage.googleapis.com/v1beta").replace(/\/+$/, "");
    const sys = messages
      .filter((m) => m.role === "system")
      .map((m) => m.content)
      .join("\n\n");
    const contents = messages
      .filter((m) => m.role !== "system")
      .map((m) => ({
        role: m.role === "assistant" ? "model" : "user",
        parts: [{ text: m.content }],
      }));
    const body: Record<string, unknown> = {
      contents,
      generationConfig: {
        temperature: opts?.temperature ?? 0.6,
        ...(opts?.jsonMode ? { responseMimeType: "application/json" } : {}),
      },
    };
    if (sys) {
      body.systemInstruction = { parts: [{ text: sys }] };
    }
    const url = `${base}/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      throw new Error(`Gemini API 请求失败 (${res.status}): ${errText.slice(0, 180)}`);
    }
    const data = await res.json();
    const text = data?.candidates?.[0]?.content?.parts?.map((p: { text?: string }) => p.text || "").join("") || "";
    if (!text.trim()) throw new Error("AI 返回内容为空，请重试。");
    return text.trim();
  }

  // OpenAI-compatible endpoint (DeepSeek, OpenAI, SiliconFlow, OpenRouter, etc.)
  const base = (cfg.baseUrl || "https://api.openai.com/v1").replace(/\/+$/, "");
  const endpoint = base.endsWith("/chat/completions") ? base : `${base}/chat/completions`;
  const body: Record<string, unknown> = {
    model,
    messages,
    temperature: opts?.temperature ?? 0.6,
  };
  if (opts?.jsonMode) {
    body.response_format = { type: "json_object" };
  }
  const res = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`AI API 请求失败 (${res.status}): ${errText.slice(0, 180)}`);
  }
  const data = await res.json();
  const text = data?.choices?.[0]?.message?.content || "";
  if (!text.trim()) throw new Error("AI 返回内容为空，请重试。");
  return text.trim();
}

export function extractJsonObject<T>(raw: string): T {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  const start = candidate.indexOf("{");
  const end = candidate.lastIndexOf("}");
  if (start === -1 || end === -1 || end <= start) {
    throw new Error("AI 返回的格式不是有效 JSON，请重新生成。");
  }
  return JSON.parse(candidate.slice(start, end + 1)) as T;
}
