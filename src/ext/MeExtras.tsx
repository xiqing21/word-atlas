import { Bell, BellRing } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "../ui/Toast";
import { CloudSync } from "./CloudSync";
import "./ext.css";
import { getAndroidBridge } from "./storage";

interface ReminderState {
  enabled: boolean;
  hour: number;
  minute: number;
}

export function MeExtras() {
  const bridge = getAndroidBridge();
  const isAndroid = Boolean(bridge?.isAndroidApp?.());
  const [rem, setRem] = useState<ReminderState>({ enabled: false, hour: 21, minute: 0 });

  useEffect(() => {
    if (!isAndroid || !bridge?.getReminderConfig) return;
    try {
      const parsed = JSON.parse(bridge.getReminderConfig());
      setRem({
        enabled: Boolean(parsed.enabled),
        hour: Number.isFinite(parsed.hour) ? parsed.hour : 21,
        minute: Number.isFinite(parsed.minute) ? parsed.minute : 0,
      });
    } catch {
      // ignore
    }
  }, [isAndroid, bridge]);

  const timeValue = `${String(rem.hour).padStart(2, "0")}:${String(rem.minute).padStart(2, "0")}`;

  const applyReminder = (next: ReminderState) => {
    setRem(next);
    if (!bridge?.setDailyReminder) return;
    const ok = bridge.setDailyReminder(next.enabled, next.hour, next.minute);
    if (ok) {
      toast(
        next.enabled
          ? `已开启每日 ${String(next.hour).padStart(2, "0")}:${String(next.minute).padStart(2, "0")} 复习提醒`
          : "已关闭每日学习提醒",
        "ok",
      );
    } else {
      toast("请在系统设置中允许词光发送通知", "warn");
    }
  };

  return (
    <div className="me-grid" style={{ marginTop: 18 }}>
      <section className="panel">
        <CloudSync />
      </section>

      <section className="panel ext-stack">
        <div className="ext-between">
          <h3 className="eyebrow" style={{ margin: 0 }}>
            <Bell size={14} style={{ verticalAlign: "-2px", marginRight: 6 }} />
            每日学习提醒（安卓客户端）
          </h3>
          <span className={`ext-badge ${isAndroid ? "is-sage" : ""}`}>
            {isAndroid ? "安卓 App 已连接" : "仅安卓 App 可用"}
          </span>
        </div>

        {isAndroid ? (
          <>
            <p className="ext-note">每天到点推送系统通知提醒你打开词光完成 FSRS 间隔复习，手机重启后自动保留。</p>
            <div className="ext-row">
              <label style={{ display: "inline-flex", alignItems: "center", gap: 8, fontSize: 14, fontWeight: 600 }}>
                <input
                  type="checkbox"
                  checked={rem.enabled}
                  onChange={(e) => applyReminder({ ...rem, enabled: e.target.checked })}
                />
                开启每日提醒
              </label>
              <input
                type="time"
                className="ext-input"
                style={{ width: 130 }}
                value={timeValue}
                onChange={(e) => {
                  const [h, m] = e.target.value.split(":").map(Number);
                  if (Number.isFinite(h) && Number.isFinite(m)) {
                    applyReminder({ ...rem, hour: h, minute: m });
                  }
                }}
              />
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => {
                  const ok = bridge?.sendTestNotification?.();
                  toast(ok ? "已发送测试通知，请查看手机通知栏" : "发送失败，请检查通知权限", ok ? "ok" : "warn");
                }}
              >
                <BellRing size={15} /> 测试通知
              </button>
            </div>
          </>
        ) : (
          <p className="ext-note">在安卓手机上安装新版词光 APK 后，即可在此处设置本地定时复习通知提醒。</p>
        )}
      </section>
    </div>
  );
}
