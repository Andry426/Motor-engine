import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Icon from "./Icon";
import { useI18n } from "../lib/i18n";
import { jsonPretty } from "../lib/format";

/* ------------------------------------------------------------------ */
/* Structure                                                           */
/* ------------------------------------------------------------------ */
export function PageHeader({ title, subtitle, actions, eyebrow }) {
  return (
    <header className="page-header">
      <div>
        {eyebrow && <div className="eyebrow">{eyebrow}</div>}
        <h1>{title}</h1>
        {subtitle && <p className="page-subtitle">{subtitle}</p>}
      </div>
      {actions && <div className="page-actions">{actions}</div>}
    </header>
  );
}

export function Card({ title, subtitle, actions, children, className = "", flush = false, ...rest }) {
  return (
    <section className={`card ${className}`} {...rest}>
      {(title || actions) && (
        <div className={`card-head ${flush ? "card-head-flush" : ""}`}>
          <div>
            {title && <h2 className="card-title">{title}</h2>}
            {subtitle && <p className="card-subtitle">{subtitle}</p>}
          </div>
          {actions && <div className="card-actions">{actions}</div>}
        </div>
      )}
      <div className={flush ? "" : "card-body"}>{children}</div>
    </section>
  );
}

export function Chip({ tone = "neutral", children, dot = false, className = "" }) {
  return (
    <span className={`chip chip-${tone} ${className}`}>
      {dot && <span className="chip-dot" />}
      {children}
    </span>
  );
}

const EVENT_STATUS = { en_attente: "warn", en_cours: "info", traite: "success", echec: "danger" };

export function EventStatusChip({ status }) {
  const labels = {
    en_attente: "En attente",
    en_cours: "En cours",
    traite: "Traité",
    echec: "Échec",
  };
  return (
    <Chip tone={EVENT_STATUS[status] || "neutral"} dot>
      {labels[status] || status}
    </Chip>
  );
}

export function PriorityChip({ priority }) {
  const tone = priority === "critique" ? "danger" : priority === "haute" ? "warn" : "neutral";
  const libelle = priority === "critique" ? "Critique" : priority === "haute" ? "Haute" : "Normale";
  return <Chip tone={tone}>{libelle}</Chip>;
}

export function Toggle({ checked, onChange, label, disabled = false }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      className={`toggle ${checked ? "is-on" : ""}`}
      onClick={() => onChange(!checked)}
    >
      <span className="toggle-thumb" />
    </button>
  );
}

export function EmptyState({ icon = "info", title, hint, action }) {
  return (
    <div className="empty-state">
      <span className="empty-icon">
        <Icon name={icon} size={22} />
      </span>
      <strong>{title}</strong>
      {hint && <p>{hint}</p>}
      {action}
    </div>
  );
}

export function Loading({ label }) {
  const { t } = useI18n();
  return (
    <div className="loading">
      <span className="spinner" />
      <span>{label || t("common.loading")}</span>
    </div>
  );
}

export function Skeleton({ rows = 3 }) {
  return (
    <div className="skeleton-wrap">
      {Array.from({ length: rows }).map((_, index) => (
        <div className="skeleton" key={index} style={{ width: `${90 - index * 7}%` }} />
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Overlays                                                            */
/* ------------------------------------------------------------------ */
function useEscape(onClose, active = true) {
  useEffect(() => {
    if (!active) return undefined;
    const handler = (event) => {
      if (event.key === "Escape") onClose?.();
    };
    document.addEventListener("keydown", handler);
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", handler);
      document.body.style.overflow = previous;
    };
  }, [onClose, active]);
}

export function Modal({ open, onClose, title, subtitle, children, footer, wide = false }) {
  useEscape(onClose, open);
  if (!open) return null;
  return createPortal(
    <div className="overlay" onMouseDown={(event) => event.target === event.currentTarget && onClose?.()}>
      <div className={`modal ${wide ? "modal-wide" : ""}`} role="dialog" aria-modal="true" aria-label={title}>
        <header className="modal-head">
          <div>
            <h2>{title}</h2>
            {subtitle && <p>{subtitle}</p>}
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Fermer">
            <Icon name="x" size={18} />
          </button>
        </header>
        <div className="modal-body">{children}</div>
        {footer && <footer className="modal-foot">{footer}</footer>}
      </div>
    </div>,
    document.body,
  );
}

export function Drawer({ open, onClose, title, subtitle, children, footer }) {
  useEscape(onClose, open);
  if (!open) return null;
  return createPortal(
    <div className="overlay overlay-drawer" onMouseDown={(event) => event.target === event.currentTarget && onClose?.()}>
      <aside className="drawer" role="dialog" aria-modal="true" aria-label={title}>
        <header className="drawer-head">
          <div>
            <h2>{title}</h2>
            {subtitle && <p>{subtitle}</p>}
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Fermer">
            <Icon name="x" size={18} />
          </button>
        </header>
        <div className="drawer-body">{children}</div>
        {footer && <footer className="drawer-foot">{footer}</footer>}
      </aside>
    </div>,
    document.body,
  );
}

/* ------------------------------------------------------------------ */
/* Notifications éphémères                                             */
/* ------------------------------------------------------------------ */
const ToastContext = createContext(null);

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const counter = useRef(0);

  const push = useCallback((message, tone = "success", detail) => {
    const id = ++counter.current;
    setToasts((items) => [...items, { id, message, tone, detail }]);
    setTimeout(() => setToasts((items) => items.filter((item) => item.id !== id)), 4200);
  }, []);

  return (
    <ToastContext.Provider value={push}>
      {children}
      <div className="toast-stack" aria-live="polite">
        {toasts.map((toast) => (
          <div key={toast.id} className={`toast toast-${toast.tone}`}>
            <span className="toast-mark">
              <Icon name={toast.tone === "danger" ? "alert" : "check"} size={15} />
            </span>
            <div>
              <strong>{toast.message}</strong>
              {toast.detail && <p>{toast.detail}</p>}
            </div>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  return useContext(ToastContext) || (() => {});
}

/* ------------------------------------------------------------------ */
/* Blocs techniques                                                    */
/* ------------------------------------------------------------------ */
export function JsonBlock({ value, maxHeight = 320 }) {
  const { t } = useI18n();
  const [copied, setCopied] = useState(false);
  const text = typeof value === "string" ? value : jsonPretty(value);
  return (
    <div className="json-block">
      <button
        type="button"
        className="json-copy"
        onClick={async () => {
          await navigator.clipboard.writeText(text);
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        }}
      >
        <Icon name="copy" size={13} />
        {copied ? t("common.copied") : t("common.copy")}
      </button>
      <pre style={{ maxHeight }}>{text}</pre>
    </div>
  );
}

const OP_SYMBOL = {
  eq: "=", ne: "≠", gt: ">", gte: "≥", lt: "<", lte: "≤", in: "∈", not_in: "∉",
  contains: "∋", starts_with: "commence par", exists: "existe", between: "entre",
  and: "ET", or: "OU", not: "NON",
};

export function ConditionTrace({ node, depth = 0 }) {
  const { t } = useI18n();
  if (!node || typeof node !== "object") return null;
  const symbol = OP_SYMBOL[node.op] || node.op;
  const isComposite = ["and", "or", "not"].includes(node.op);
  return (
    <div className={`trace-node ${node.result ? "trace-ok" : "trace-ko"}`} style={{ "--depth": depth }}>
      <div className="trace-head">
        <span className="trace-symbol">{symbol}</span>
        {!isComposite && (
          <span className="trace-body">
            <code>{node.field}</code>
            {node.actual !== undefined && (
              <span className="trace-values">
                <span>{formatValue(node.actual)}</span>
                {node.expected !== undefined && (
                  <>
                    <Icon name="arrowRight" size={12} />
                    <span>{formatValue(node.expected)}</span>
                  </>
                )}
              </span>
            )}
            {node.expected_field && <span className="trace-field">↳ {node.expected_field}</span>}
          </span>
        )}
        <span className={`trace-result ${node.result ? "ok" : "ko"}`}>
          {node.result ? t("common.true") : t("common.false")}
        </span>
      </div>
      {node.children && (
        <div className="trace-children">
          {node.children.map((child, index) => (
            <ConditionTrace node={child} depth={depth + 1} key={index} />
          ))}
        </div>
      )}
    </div>
  );
}

function formatValue(value) {
  if (value === null) return "null";
  if (typeof value === "object") return JSON.stringify(value);
  if (typeof value === "boolean") return value ? "true" : "false";
  return String(value);
}

export function Field({ label, hint, children, className = "" }) {
  return (
    <label className={`field ${className}`}>
      <span className="field-label">{label}</span>
      {children}
      {hint && <span className="field-hint">{hint}</span>}
    </label>
  );
}

export function IconButton({ icon, label, onClick, tone = "", disabled = false }) {
  return (
    <button type="button" className={`icon-btn ${tone}`} onClick={onClick} title={label} aria-label={label} disabled={disabled}>
      <Icon name={icon} size={16} />
    </button>
  );
}
