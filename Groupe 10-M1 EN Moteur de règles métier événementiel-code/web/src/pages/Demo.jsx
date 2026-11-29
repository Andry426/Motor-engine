import React, { useState } from "react";
import Icon from "../components/Icon";
import ScenarioForm from "../components/ScenarioForm";
import { Card, Chip, PageHeader, useToast } from "../components/ui";
import { useApi } from "../lib/hooks";
import { useI18n } from "../lib/i18n";
import { useLive } from "../lib/live";
import { api } from "../lib/api";

const ICONES = {
  commande_importante: "wallet",
  client_prioritaire: "bell",
  annulation: "x",
  stock_faible: "layers",
  paiement_recu: "check",
  alerte_critique: "alert",
};

export default function Demo() {
  const { t } = useI18n();
  const { tick } = useLive();
  const toast = useToast();
  const scenarios = useApi("/api/scenarios");
  const surveillance = useApi("/api/watchdog", [tick]);
  const sante = useApi("/api/health", [tick]);
  const [lancement, setLancement] = useState(null);
  const [bascule, setBascule] = useState(false);
  const [edite, setEdite] = useState(null);

  const lancer = async (scenario) => {
    setLancement(scenario.id);
    try {
      await api("/api/demo/scenario", { method: "POST", body: { scenario: scenario.id } });
      toast(t("demo.launched"), "success", `${scenario.regle} · ${scenario.libelle}`);
    } catch (exception) {
      toast(exception.message, "danger");
    } finally {
      setTimeout(() => setLancement(null), 900);
    }
  };

  const basculerSurveillance = async () => {
    setBascule(true);
    try {
      const actif = !surveillance.data?.running;
      await api("/api/watchdog", { method: "POST", body: { enabled: actif } });
      surveillance.refresh();
      toast(actif ? t("demo.watching") : t("demo.stopped"));
    } catch (exception) {
      toast(exception.message, "danger");
    } finally {
      setBascule(false);
    }
  };

  const actif = surveillance.data?.running;
  const elements = scenarios.data?.items || [];

  return (
    <>
      <PageHeader
        title={t("demo.title")}
        subtitle={t("demo.subtitle")}
        actions={
          <button type="button" className="btn btn-ghost" onClick={() => { surveillance.refresh(); sante.refresh(); }}>
            <Icon name="refresh" size={15} />
            {t("common.refresh")}
          </button>
        }
      />

      <div className="dash-main" style={{ marginTop: 0 }}>
        <Card title={t("demo.scenarios")} subtitle={t("demo.scenariosSubtitle")}>
          <div className="scenario-grid">
            {elements.map((scenario) => (
              <div className="scenario" key={scenario.id}>
                <div className="scenario-head">
                  <span className="scenario-icon">
                    <Icon name={ICONES[scenario.id] || "zap"} size={15} />
                  </span>
                  <div>
                    <div className="scenario-title">{scenario.libelle}</div>
                    <div className="scenario-code">{scenario.regle}</div>
                  </div>
                </div>
                <p className="scenario-desc">{scenario.description}</p>
                <div className="scenario-foot">
                  <button
                    type="button"
                    className="btn btn-sm btn-dark"
                    disabled={lancement === scenario.id}
                    onClick={() => lancer(scenario)}
                  >
                    <Icon name={lancement === scenario.id ? "refresh" : "play"} size={12} />
                    {lancement === scenario.id ? t("demo.running") : t("demo.run")}
                  </button>
                  <button type="button" className="btn btn-sm btn-ghost" onClick={() => setEdite(scenario)}>
                    <Icon name="pencil" size={12} />
                    Modifier
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className="divider" />
          <div className="form-section-title">{t("demo.stepsTitle")}</div>
          <div className="steps">
            <Etape numero="01" titre="Bus" texte={t("demo.step1")} />
            <Etape numero="02" titre="Règles" texte={t("demo.step2")} />
            <Etape numero="03" titre="Fenêtres" texte={t("demo.step3")} />
          </div>
        </Card>

        <div className="demo-side">
          <Card
            title={t("demo.watcher")}
            subtitle={t("demo.watcherSubtitle")}
            actions={
              <button type="button" className="btn btn-sm btn-ghost" onClick={basculerSurveillance} disabled={bascule}>
                <Icon name="power" size={13} />
                {actif ? t("demo.disable") : t("demo.enable")}
              </button>
            }
          >
            <div className="watchdog-state">
              <span className={`big-dot ${actif ? "on" : ""}`} />
              <div style={{ flex: 1 }}>
                <div className="cell-strong">{actif ? t("demo.watching") : t("demo.stopped")}</div>
                <div className="cell-sub mono" style={{ fontSize: 10 }} title={surveillance.data?.path}>…/dropbox</div>
              </div>
              <Chip tone={actif ? "success" : "neutral"} dot>{actif ? "ACTIF" : "ARRÊT"}</Chip>
            </div>
            <div style={{ marginTop: 12 }}>
              <div className="kv"><span>{t("demo.processedFiles")}</span><code>{surveillance.data?.processed ?? 0}</code></div>
              <div className="kv"><span>{t("demo.lastFile")}</span><code>{surveillance.data?.last_file || "—"}</code></div>
              {surveillance.data?.last_error && (
                <div className="kv"><span>{t("demo.lastError")}</span><code style={{ color: "var(--danger)" }}>{surveillance.data.last_error}</code></div>
              )}
            </div>
            <div className="help-box" style={{ marginTop: 12 }}>
              <strong>{t("demo.hint")}</strong>
              <pre style={{ margin: "6px 0 0", fontSize: 10, whiteSpace: "pre-wrap" }}>{`echo '{"type":"stock.faible","payload":{"code_produit":"SKU-9001","produit":"Test","disponible":2,"seuil_minimum":10}}' > dropbox/evenement.json`}</pre>
            </div>
          </Card>

          <Card title={t("demo.service")}>
            <div className="kv"><span>{t("demo.queue")}</span><code>{sante.data?.queue ?? "—"}</code></div>
            <div className="kv"><span>{t("demo.workers")}</span><code>2</code></div>
            <div className="kv"><span>{t("demo.events")}</span><code>{sante.data?.events ?? "—"}</code></div>
            <div className="kv"><span>{t("demo.database")}</span><code>data/engine.db</code></div>
          </Card>
        </div>
      </div>

      <ScenarioForm
        open={Boolean(edite)}
        scenario={edite}
        onClose={() => setEdite(null)}
        onEnregistre={() => {
          toast("Scénario modifié.");
          setEdite(null);
          scenarios.refresh();
        }}
      />
    </>
  );
}

function Etape({ numero, titre, texte }) {
  return (
    <div className="step">
      <span className="step-num">{numero}</span>
      <div>
        <strong>{titre}</strong>
        <p>{texte}</p>
      </div>
    </div>
  );
}
