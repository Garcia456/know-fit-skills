import { useCallback, useEffect, useState } from 'react';
import type {
  ProtocolMcpTestResponse,
  ProtocolSettingsSnapshot,
} from '../shared/protocol.js';
import type { KnowfitClientApi } from './api.js';

export interface BundleSettingsCardProps {
  api: KnowfitClientApi;
  view?: 'summary' | 'page';
}

export function BundleSettingsCard({ api, view = 'page' }: BundleSettingsCardProps) {
  const [snapshot, setSnapshot] = useState<ProtocolSettingsSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);

  const [dataDir, setDataDir] = useState('');
  const [mcpUrl, setMcpUrl] = useState('');
  const [mcpTokenInput, setMcpTokenInput] = useState('');
  const [clearToken, setClearToken] = useState(false);
  const [defaultRpe, setDefaultRpe] = useState('');
  const [heightCm, setHeightCm] = useState('');
  const [goal, setGoal] = useState('');
  const [trainingFreq, setTrainingFreq] = useState('');
  const [unitPref, setUnitPref] = useState<'kg' | 'lb'>('kg');

  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [testResult, setTestResult] = useState<ProtocolMcpTestResponse | null>(null);

  const hydrateFromSnapshot = useCallback((next: ProtocolSettingsSnapshot) => {
    setSnapshot(next);
    setDataDir(next.data_dir);
    setMcpUrl(next.mcp_url);
    setMcpTokenInput('');
    setClearToken(false);
    setDefaultRpe(next.profile.default_rpe === null ? '' : String(next.profile.default_rpe));
    setHeightCm(next.profile.height_cm === null ? '' : String(next.profile.height_cm));
    setGoal(next.profile.goal ?? '');
    setTrainingFreq(
      next.profile.training_frequency === null ? '' : String(next.profile.training_frequency),
    );
    setUnitPref(next.profile.unit_pref);
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    api
      .getSettings()
      .then((res) => {
        if (!cancelled) hydrateFromSnapshot(res);
      })
      .catch((error) => {
        if (!cancelled) {
          setFeedback({
            kind: 'error',
            text: error instanceof Error ? error.message : String(error),
          });
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [api, hydrateFromSnapshot]);

  if (view === 'summary') {
    return <span>配置本地训练数据目录、远程知识库 MCP 连接与个人训练档案</span>;
  }

  const handleSave = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setFeedback(null);

    const parsedRpe = defaultRpe.trim() === '' ? null : Number(defaultRpe);
    if (parsedRpe !== null && (!Number.isFinite(parsedRpe) || parsedRpe < 7 || parsedRpe > 10)) {
      setFeedback({ kind: 'error', text: '默认 RPE 必须在 7 到 10 之间' });
      setSaving(false);
      return;
    }

    const parsedHeight = heightCm.trim() === '' ? null : Number(heightCm);
    if (parsedHeight !== null && (!Number.isFinite(parsedHeight) || parsedHeight <= 0)) {
      setFeedback({ kind: 'error', text: '身高必须为正数 (cm)' });
      setSaving(false);
      return;
    }

    const parsedFreq = trainingFreq.trim() === '' ? null : Math.round(Number(trainingFreq));
    if (parsedFreq !== null && (!Number.isInteger(parsedFreq) || parsedFreq < 1 || parsedFreq > 14)) {
      setFeedback({ kind: 'error', text: '每周训练频率必须在 1 到 14 次之间' });
      setSaving(false);
      return;
    }

    try {
      const updated = await api.updateSettings({
        data_dir: dataDir.trim(),
        mcp_url: mcpUrl.trim(),
        ...(clearToken
          ? { clear_mcp_token: true }
          : mcpTokenInput.trim()
            ? { mcp_token: mcpTokenInput.trim() }
            : {}),
        profile: {
          default_rpe: parsedRpe,
          height_cm: parsedHeight,
          goal: goal.trim() || null,
          training_frequency: parsedFreq,
          unit_pref: unitPref,
        },
      });
      hydrateFromSnapshot(updated);
      setFeedback({ kind: 'ok', text: '设置与训练档案已保存' });
    } catch (error) {
      setFeedback({
        kind: 'error',
        text: error instanceof Error ? error.message : String(error),
      });
    } finally {
      setSaving(false);
    }
  };

  const handleTestMcp = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      const res = await api.testMcp({
        mcp_url: mcpUrl.trim(),
        ...(mcpTokenInput.trim() ? { mcp_token: mcpTokenInput.trim() } : {}),
      });
      setTestResult(res);
    } catch (error) {
      setTestResult({
        ok: false,
        url: mcpUrl.trim(),
        status: null,
        latency_ms: 0,
        server_name: null,
        protocol_version: null,
        message: error instanceof Error ? error.message : String(error),
      });
    } finally {
      setTesting(false);
    }
  };

  return (
    <section className="kf-root kf-settings-card" data-testid="knowfit-bundle-settings">
      <div className="kf-card-head">
        <h4>Know-Fit 插件配置</h4>
        <span className="kf-badge">本地存储 + 远程 MCP</span>
      </div>

      {loading ? (
        <div className="kf-loading">正在读取配置…</div>
      ) : (
        <form className="kf-form" onSubmit={(e) => void handleSave(e)}>
          <div className="kf-form-section">
            <h5>数据与远程知识库 MCP</h5>
            <label className="kf-field">
              <span>本地数据目录 (KNOWFIT_DATA_DIR)</span>
              <input
                type="text"
                aria-label="本地数据目录"
                placeholder="~/know-fit-data"
                value={dataDir}
                onChange={(e) => {
                  setDataDir(e.target.value);
                }}
              />
            </label>

            <label className="kf-field">
              <span>远程知识库 MCP URL (KNOWFIT_MCP_URL)</span>
              <input
                type="url"
                aria-label="远程知识库 MCP URL"
                placeholder="https://your-know-fit-host.example.com/mcp"
                value={mcpUrl}
                onChange={(e) => {
                  setMcpUrl(e.target.value);
                }}
              />
            </label>

            <label className="kf-field">
              <span>
                Bearer Token (KNOWFIT_MCP_TOKEN)
                {snapshot?.has_mcp_token && !clearToken ? (
                  <em className="kf-token-mask" data-testid="knowfit-token-mask">
                    {' '}
                    当前已保存：{snapshot.mcp_token_masked}
                  </em>
                ) : null}
              </span>
              <div className="kf-token-row">
                <input
                  type="password"
                  aria-label="Bearer Token"
                  placeholder={
                    snapshot?.has_mcp_token && !clearToken
                      ? '留空保持当前密钥，或输入新密钥覆盖'
                      : '输入 Bearer Token（可选）'
                  }
                  value={mcpTokenInput}
                  onChange={(e) => {
                    setMcpTokenInput(e.target.value);
                    if (e.target.value) setClearToken(false);
                  }}
                />
                {snapshot?.has_mcp_token ? (
                  <button
                    type="button"
                    className="kf-btn-ghost"
                    onClick={() => {
                      setClearToken((prev) => !prev);
                      setMcpTokenInput('');
                    }}
                  >
                    {clearToken ? '撤销清除' : '清除密钥'}
                  </button>
                ) : null}
              </div>
            </label>

            <div className="kf-actions">
              <button
                type="button"
                className="kf-btn-secondary"
                disabled={testing}
                onClick={() => {
                  void handleTestMcp();
                }}
              >
                {testing ? '测试中…' : '测试连通性'}
              </button>
            </div>

            {testResult ? (
              <div
                className={`kf-alert ${testResult.ok ? 'is-ok' : 'is-error'}`}
                data-testid="knowfit-mcp-test-result"
                role="status"
              >
                {testResult.message}
                {testResult.ok ? ` (${String(testResult.latency_ms)} ms)` : ''}
              </div>
            ) : null}
          </div>

          <div className="kf-form-section">
            <h5>训练档案</h5>
            <div className="kf-field-grid">
              <label className="kf-field">
                <span>默认 RPE (7–10)</span>
                <input
                  type="number"
                  min="7"
                  max="10"
                  step="0.5"
                  aria-label="默认 RPE"
                  placeholder="8"
                  value={defaultRpe}
                  onChange={(e) => {
                    setDefaultRpe(e.target.value);
                  }}
                />
              </label>

              <label className="kf-field">
                <span>身高 (cm)</span>
                <input
                  type="number"
                  step="0.5"
                  aria-label="身高"
                  placeholder="175"
                  value={heightCm}
                  onChange={(e) => {
                    setHeightCm(e.target.value);
                  }}
                />
              </label>

              <label className="kf-field">
                <span>训练目标</span>
                <input
                  type="text"
                  aria-label="训练目标"
                  placeholder="增肌 / 减脂 / 力量"
                  value={goal}
                  onChange={(e) => {
                    setGoal(e.target.value);
                  }}
                />
              </label>

              <label className="kf-field">
                <span>每周训练频率 (天/周)</span>
                <input
                  type="number"
                  min="1"
                  max="14"
                  aria-label="每周训练频率"
                  placeholder="4"
                  value={trainingFreq}
                  onChange={(e) => {
                    setTrainingFreq(e.target.value);
                  }}
                />
              </label>

              <label className="kf-field">
                <span>重量单位偏好</span>
                <select
                  aria-label="重量单位偏好"
                  value={unitPref}
                  onChange={(e) => {
                    setUnitPref(e.target.value as 'kg' | 'lb');
                  }}
                >
                  <option value="kg">kg</option>
                  <option value="lb">lb</option>
                </select>
              </label>
            </div>
          </div>

          {feedback ? (
            <div
              className={`kf-alert ${feedback.kind === 'ok' ? 'is-ok' : 'is-error'}`}
              role="status"
            >
              {feedback.text}
            </div>
          ) : null}

          <div className="kf-actions">
            <button type="submit" className="kf-btn-primary" disabled={saving}>
              {saving ? '保存中…' : '保存设置'}
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
