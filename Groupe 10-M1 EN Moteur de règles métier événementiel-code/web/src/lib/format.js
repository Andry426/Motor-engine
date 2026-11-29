const LOCALES = { fr: "fr-FR", en: "en-GB" };

export function locale(lang) {
  return LOCALES[lang] || "fr-FR";
}

export function fmtNumber(value, lang = "fr", options = {}) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return "—";
  return new Intl.NumberFormat(locale(lang), { maximumFractionDigits: 1, ...options }).format(Number(value));
}

export function fmtAmount(value, lang = "fr") {
  if (value === null || value === undefined) return "—";
  return `${new Intl.NumberFormat(locale(lang), { maximumFractionDigits: 0 }).format(Number(value))} Ar`;
}

export function fmtPercent(value, lang = "fr") {
  if (value === null || value === undefined) return "—";
  return `${new Intl.NumberFormat(locale(lang), { maximumFractionDigits: 1 }).format(Number(value))} %`;
}

export function parseDate(value) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function fmtDateTime(value, lang = "fr") {
  const date = parseDate(value);
  if (!date) return "—";
  return new Intl.DateTimeFormat(locale(lang), {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

export function fmtFullTime(value, lang = "fr") {
  const date = parseDate(value);
  if (!date) return "—";
  return new Intl.DateTimeFormat(locale(lang), {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).format(date);
}

export function fmtTime(value, lang = "fr") {
  const date = parseDate(value);
  if (!date) return "—";
  return new Intl.DateTimeFormat(locale(lang), { hour: "2-digit", minute: "2-digit" }).format(date);
}

export function fmtDay(value, lang = "fr") {
  const date = typeof value === "string" && value.length === 10 ? new Date(`${value}T12:00:00Z`) : parseDate(value);
  if (!date) return "—";
  return new Intl.DateTimeFormat(locale(lang), { weekday: "short", day: "2-digit" }).format(date);
}

export function timeAgo(value, lang = "fr", t) {
  const date = parseDate(value);
  if (!date) return "—";
  const seconds = Math.round((Date.now() - date.getTime()) / 1000);
  if (seconds < 45) return t ? t("time.justNow") : "just now";
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return lang === "fr" ? `il y a ${minutes} min` : `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return lang === "fr" ? `il y a ${hours} h` : `${hours} h ago`;
  const days = Math.round(hours / 24);
  return lang === "fr" ? `il y a ${days} j` : `${days} d ago`;
}

export function truncate(value, length = 10) {
  if (!value) return "—";
  return value.length > length ? `${value.slice(0, length)}…` : value;
}

export function formatDelay(ms) {
  if (ms === null || ms === undefined) return "—";
  if (Number(ms) >= 500) return `${(Number(ms) / 1000).toFixed(1).replace(".", ",")} s`;
  return `${Number(ms)} ms`;
}

export function jsonPretty(value) {
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return String(value);
  }
}
