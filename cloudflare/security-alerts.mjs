// Zero-PII, zero-secret Security Alerting engine for CardioSim Heart Hero.
// Evaluates sliding-window thresholds for high-priority security incidents and dispatches
// sanitized structured alerts (and optional HTTPS webhook via ctx.waitUntil without blocking).

const SAFE_DETAIL_KEYS = new Set([
  'path', 'method', 'status', 'scope', 'report', 'caseId', 'verificationStatus',
  'count', 'windowSec', 'threshold', 'retryAfter', 'alreadyRevoked', 'reason',
  'quotaMetric', 'usagePct', 'database', 'stage',
]);

function sanitizeDetail(detail = {}) {
  const clean = {};
  for (const [key, value] of Object.entries(detail)) {
    if (!SAFE_DETAIL_KEYS.has(key)) continue;
    if (typeof value === 'string') {
      // Never allow accidental emails, cookies, or bearer tokens into alerts.
      if (/@|__Host-|Bearer\s/i.test(value)) continue;
      clean[key] = value.slice(0, 128);
    } else if (typeof value === 'number' || typeof value === 'boolean') {
      clean[key] = value;
    }
  }
  return clean;
}

export function validAlertWebhookUrl(url) {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' && Boolean(parsed.hostname) &&
      !['localhost', '127.0.0.1', '[::1]'].includes(parsed.hostname.toLowerCase());
  } catch {
    return false;
  }
}

export function createSecurityAlerter({
  webhookUrl = '',
  fetcher = fetch,
  now = Date.now,
  onAlert,
  thresholds = {},
} = {}) {
  const cfg = {
    adminDenialsCount: thresholds.adminDenialsCount ?? 5,
    adminDenialsWindowMs: thresholds.adminDenialsWindowMs ?? 300_000,
    scoreAnomalyCount: thresholds.scoreAnomalyCount ?? 3,
    scoreAnomalyWindowMs: thresholds.scoreAnomalyWindowMs ?? 300_000,
    exportBurstCount: thresholds.exportBurstCount ?? 5,
    exportBurstWindowMs: thresholds.exportBurstWindowMs ?? 600_000,
    cooldownMs: thresholds.cooldownMs ?? 300_000,
  };
  const validWebhook = validAlertWebhookUrl(webhookUrl) ? webhookUrl : '';
  const windows = new Map();
  const lastFired = new Map();

  function recordWindow(bucket, windowMs, ts) {
    const list = (windows.get(bucket) ?? []).filter(t => ts - t < windowMs);
    list.push(ts);
    windows.set(bucket, list);
    return list.length;
  }

  function dispatch(severity, alertType, detail, ctx) {
    const ts = now();
    const prev = lastFired.get(alertType) ?? -Infinity;
    if (severity !== 'immediate' && ts - prev < cfg.cooldownMs) return null;
    lastFired.set(alertType, ts);

    const payload = {
      type: 'cardiosim_security_alert',
      severity: severity === 'immediate' ? 'high' : severity,
      alert: alertType,
      at: new Date(ts).toISOString(),
      detail: sanitizeDetail(detail),
    };

    if (typeof onAlert === 'function') {
      try { onAlert(payload); } catch { /* alerting never interrupts user traffic */ }
    } else {
      try { console.error(JSON.stringify(payload)); } catch { /* ignore */ }
    }

    if (validWebhook) {
      const task = fetcher(validWebhook, {
        method: 'POST',
        redirect: 'manual',
        signal: AbortSignal.timeout(5_000),
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: `[CardioSim Security ${payload.severity.toUpperCase()}] ${payload.alert} @ ${payload.at} ${JSON.stringify(payload.detail)}`,
          ...payload,
        }),
      }).catch(() => {});
      if (typeof ctx?.waitUntil === 'function') ctx.waitUntil(task);
    }
    return payload;
  }

  return {
    observe(event, detail = {}, ctx) {
      const ts = now();
      if (event === 'research_integrity_violation') {
        return dispatch('immediate', 'research_integrity_tamper', detail, ctx);
      }
      if (event === 'admin_revoked') {
        return dispatch('immediate', 'admin_revoked', detail, ctx);
      }
      if (event === 'backup_failed') {
        return dispatch('immediate', 'backup_failed', detail, ctx);
      }
      if (event === 'd1_quota_warning') {
        return dispatch('high', 'd1_quota_warning', detail, ctx);
      }
      if ((event === 'unauthorized_api' || event === 'forbidden_admin') && String(detail.path ?? '').includes('/admin/')) {
        const count = recordWindow('admin_denials', cfg.adminDenialsWindowMs, ts);
        if (count >= cfg.adminDenialsCount) {
          return dispatch('high', 'repeated_admin_denials', {
            ...detail, count, windowSec: Math.round(cfg.adminDenialsWindowMs / 1000), threshold: cfg.adminDenialsCount,
          }, ctx);
        }
      }
      if (event === 'invalid_case_score' || event === 'case_review_required') {
        const count = recordWindow('score_anomalies', cfg.scoreAnomalyWindowMs, ts);
        if (count >= cfg.scoreAnomalyCount) {
          return dispatch('medium', 'case_score_anomaly_spike', {
            ...detail, count, windowSec: Math.round(cfg.scoreAnomalyWindowMs / 1000), threshold: cfg.scoreAnomalyCount,
          }, ctx);
        }
      }
      if (event === 'admin_export' || event === 'admin_export_blocked') {
        const count = recordWindow('admin_exports', cfg.exportBurstWindowMs, ts);
        if (event === 'admin_export_blocked' || count >= cfg.exportBurstCount) {
          return dispatch('medium', 'anomalous_research_export', {
            ...detail, count, windowSec: Math.round(cfg.exportBurstWindowMs / 1000), threshold: cfg.exportBurstCount,
          }, ctx);
        }
      }
      return null;
    },
  };
}
