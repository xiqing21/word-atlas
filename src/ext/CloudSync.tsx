import { CloudDownload, CloudUpload, RefreshCw } from "lucide-react";
import { useState } from "react";
import { exportBackup, importBackup, store } from "../store/store";
import { toast } from "../ui/Toast";
import { loadSyncConfig, saveSyncConfig, type CloudSyncConfig } from "./storage";

const BACKUP_FILE = "word-atlas-backup.json";

export function CloudSync() {
  const [cfg, setCfg] = useState<CloudSyncConfig>(() => loadSyncConfig());
  const [busy, setBusy] = useState(false);

  const patch = (next: Partial<CloudSyncConfig>) => {
    const merged = { ...cfg, ...next };
    setCfg(merged);
    saveSyncConfig(merged);
  };

  const pushToCloud = async () => {
    setBusy(true);
    try {
      const payload = exportBackup();
      if (cfg.provider === "gist") {
        const token = cfg.gistToken.trim();
        if (!token) throw new Error("请先填写 GitHub Personal Access Token（需勾选 gist 权限）");
        const headers = {
          Authorization: `Bearer ${token}`,
          Accept: "application/vnd.github+json",
          "Content-Type": "application/json",
        };
        const body = JSON.stringify({
          description: "Word Atlas learning progress backup",
          public: false,
          files: { [BACKUP_FILE]: { content: payload } },
        });
        const url = cfg.gistId.trim()
          ? `https://api.github.com/gists/${encodeURIComponent(cfg.gistId.trim())}`
          : "https://api.github.com/gists";
        const method = cfg.gistId.trim() ? "PATCH" : "POST";
        const res = await fetch(url, { method, headers, body });
        if (!res.ok) throw new Error(`GitHub Gist 上传失败 (${res.status})，请检查 Token 权限或 Gist ID`);
        const data = await res.json();
        patch({ gistId: data.id || cfg.gistId, lastSyncedAt: Date.now() });
        toast("已成功上传学习进度到私有 GitHub Gist", "ok");
      } else {
        const base = cfg.webdavUrl.trim().replace(/\/+$/, "");
        if (!base || !cfg.webdavUser.trim() || !cfg.webdavPass.trim()) {
          throw new Error("请完整填写 WebDAV 地址、账号和应用密码");
        }
        const auth = btoa(`${cfg.webdavUser.trim()}:${cfg.webdavPass.trim()}`);
        const res = await fetch(`${base}/${BACKUP_FILE}`, {
          method: "PUT",
          headers: {
            Authorization: `Basic ${auth}`,
            "Content-Type": "application/json; charset=utf-8",
          },
          body: payload,
        });
        if (!res.ok) throw new Error(`WebDAV 上传失败 (${res.status})，请确认目录存在且允许 CORS`);
        patch({ lastSyncedAt: Date.now() });
        toast("已成功上传学习进度到 WebDAV", "ok");
      }
    } catch (e) {
      toast(e instanceof Error ? e.message : "云端上传失败", "warn");
    } finally {
      setBusy(false);
    }
  };

  const pullFromCloud = async () => {
    setBusy(true);
    try {
      let rawText = "";
      if (cfg.provider === "gist") {
        const token = cfg.gistToken.trim();
        const gistId = cfg.gistId.trim();
        if (!token || !gistId) throw new Error("拉取前请填写 GitHub Token 和 Gist ID");
        const res = await fetch(`https://api.github.com/gists/${encodeURIComponent(gistId)}`, {
          headers: {
            Authorization: `Bearer ${token}`,
            Accept: "application/vnd.github+json",
          },
        });
        if (!res.ok) throw new Error(`GitHub Gist 拉取失败 (${res.status})`);
        const data = await res.json();
        const fileObj = data?.files?.[BACKUP_FILE];
        if (!fileObj) throw new Error(`该 Gist 中未找到 ${BACKUP_FILE}`);
        rawText = fileObj.truncated && fileObj.raw_url ? await (await fetch(fileObj.raw_url)).text() : fileObj.content || "";
      } else {
        const base = cfg.webdavUrl.trim().replace(/\/+$/, "");
        if (!base || !cfg.webdavUser.trim() || !cfg.webdavPass.trim()) {
          throw new Error("请完整填写 WebDAV 地址、账号和应用密码");
        }
        const auth = btoa(`${cfg.webdavUser.trim()}:${cfg.webdavPass.trim()}`);
        const res = await fetch(`${base}/${BACKUP_FILE}`, {
          method: "GET",
          headers: { Authorization: `Basic ${auth}` },
        });
        if (!res.ok) throw new Error(`WebDAV 拉取失败 (${res.status})`);
        rawText = await res.text();
      }

      const existing = Object.keys(store.get().progress.cards).length;
      if (existing > 0 && !confirm(`从云端恢复将覆盖当前设备上的 ${existing} 条学习记录，确定继续？`)) {
        return;
      }
      const r = importBackup(rawText);
      if (!r.ok) throw new Error(r.error);
      patch({ lastSyncedAt: Date.now() });
      toast(`云端同步成功：已恢复 ${r.cards} 个词的学习记录`, "ok");
    } catch (e) {
      toast(e instanceof Error ? e.message : "云端拉取失败", "warn");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="ext-stack">
      <div className="ext-between">
        <h3 className="eyebrow" style={{ margin: 0 }}>
          跨设备云同步
        </h3>
        {cfg.lastSyncedAt && (
          <span className="ext-badge">上次同步：{new Date(cfg.lastSyncedAt).toLocaleString()}</span>
        )}
      </div>

      <p className="ext-note">
        使用你自己的私有 GitHub Gist（推荐，零跨域问题）或 WebDAV（如坚果云）同步全部 FSRS 复习记录与收藏，实现安卓与电脑端互通。
      </p>

      <div className="segmented" style={{ alignSelf: "flex-start" }}>
        <button className={cfg.provider === "gist" ? "is-on" : ""} onClick={() => patch({ provider: "gist" })}>
          GitHub Gist（推荐）
        </button>
        <button className={cfg.provider === "webdav" ? "is-on" : ""} onClick={() => patch({ provider: "webdav" })}>
          WebDAV
        </button>
      </div>

      {cfg.provider === "gist" ? (
        <div className="ext-grid-2">
          <label className="ext-label">
            <strong>GitHub Token（仅需 gist 权限）</strong>
            <input
              type="password"
              className="ext-input"
              placeholder="ghp_... 或 github_pat_..."
              value={cfg.gistToken}
              onChange={(e) => patch({ gistToken: e.target.value })}
            />
          </label>
          <label className="ext-label">
            <strong>Gist ID（首次上传自动生成）</strong>
            <input
              className="ext-input"
              placeholder="留空首次上传会自动创建私有 Gist"
              value={cfg.gistId}
              onChange={(e) => patch({ gistId: e.target.value })}
            />
          </label>
        </div>
      ) : (
        <div className="ext-stack">
          <label className="ext-label">
            <strong>WebDAV 目录地址</strong>
            <input
              className="ext-input"
              placeholder="https://dav.jianguoyun.com/dav/word-atlas/"
              value={cfg.webdavUrl}
              onChange={(e) => patch({ webdavUrl: e.target.value })}
            />
          </label>
          <div className="ext-grid-2">
            <label className="ext-label">
              <strong>账号 / 邮箱</strong>
              <input
                className="ext-input"
                value={cfg.webdavUser}
                onChange={(e) => patch({ webdavUser: e.target.value })}
              />
            </label>
            <label className="ext-label">
              <strong>应用专用密码</strong>
              <input
                type="password"
                className="ext-input"
                value={cfg.webdavPass}
                onChange={(e) => patch({ webdavPass: e.target.value })}
              />
            </label>
          </div>
        </div>
      )}

      <div className="ext-row">
        <button className="btn btn-primary" disabled={busy} onClick={pushToCloud}>
          {busy ? <RefreshCw size={15} /> : <CloudUpload size={15} />} 上传到云端
        </button>
        <button className="btn btn-ghost" disabled={busy} onClick={pullFromCloud}>
          <CloudDownload size={15} /> 从云端拉取
        </button>
      </div>
    </div>
  );
}
