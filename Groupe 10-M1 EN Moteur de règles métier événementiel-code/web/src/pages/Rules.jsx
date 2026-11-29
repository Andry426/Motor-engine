import React, { useState } from "react";
import Icon from "../components/Icon";
import RuleForm from "../components/RuleForm";
import { Card, Chip, EmptyState, Modal, PageHeader, Skeleton, Toggle, useToast } from "../components/ui";
import { useApi } from "../lib/hooks";
import { useI18n } from "../lib/i18n";
import { useLive } from "../lib/live";
import { api } from "../lib/api";
import { metaEvenement } from "../lib/events";
import { formatDelay } from "../lib/format";

export default function Rules() {
  const { t } = useI18n();
  const { tick } = useLive();
  const toast = useToast();
  const { data, loading, error, refresh } = useApi("/api/rules", [tick]);
  const [ajout, setAjout] = useState(false);
  const [editee, setEditee] = useState(null);
  const [suppression, setSuppression] = useState(null);
  const [suppressionEnCours, setSuppressionEnCours] = useState(false);

  const regles = data?.items || [];
  const actives = regles.filter((regle) => regle.enabled).length;

  const basculer = async (regle) => {
    try {
      await api(`/api/rules/${regle.id}/toggle`, { method: "PATCH" });
      toast(regle.enabled ? t("rules.disabled") : t("rules.enabled"));
      refresh();
    } catch (exception) {
      toast(exception.message, "danger");
    }
  };

  const supprimer = async () => {
    if (!suppression) return;
    setSuppressionEnCours(true);
    try {
      await api(`/api/rules/${suppression.id}`, { method: "DELETE" });
      toast("Règle supprimée.");
      setSuppression(null);
      refresh();
    } catch (exception) {
      toast(exception.message, "danger");
    } finally {
      setSuppressionEnCours(false);
    }
  };

  return (
    <>
      <PageHeader
        title={t("rules.title")}
        subtitle={t("rules.subtitle")}
        actions={
          <div className="row" style={{ gap: 8 }}>
            <button type="button" className="btn btn-primary" onClick={() => { setEditee(null); setAjout(true); }}>
              <Icon name="plus" size={15} />
              Ajouter une règle
            </button>
            <button type="button" className="btn btn-ghost" onClick={() => refresh()}>
              <Icon name="refresh" size={15} />
              {t("common.refresh")}
            </button>
          </div>
        }
      />

      <div className="row" style={{ marginBottom: 16 }}>
        <span className="pill-count">{t("rules.activeCount", { n: actives, total: regles.length })}</span>
      </div>

      {error && <div className="form-error" style={{ marginBottom: 16 }}>{error.message}</div>}
      {loading && !data ? (
        <Skeleton rows={4} />
      ) : !regles.length ? (
        <Card><EmptyState icon="sliders" title={t("rules.empty")} /></Card>
      ) : (
        <div className="rules-grid">
          {regles.map((regle) => {
            const evenement = metaEvenement(regle.event_type);
            return (
              <article
                className={`card rule-card ${regle.enabled ? "" : "is-off"}`}
                key={regle.id}
                style={{ "--couleur-regle": regle.color }}
              >
                <div className="rule-strip" />
                <div className="rule-head">
                  <span className="rule-code">{regle.code}</span>
                  <span className="chip chip-neutral">{formatDelay(regle.delay_ms)}</span>
                  <span className="spacer" />
                  <button type="button" className="icon-btn" onClick={() => setEditee(regle)} title="Modifier la règle" aria-label="Modifier la règle">
                    <Icon name="pencil" size={14} />
                  </button>
                  <button type="button" className="icon-btn" onClick={() => setSuppression(regle)} title="Supprimer la règle" aria-label="Supprimer la règle">
                    <Icon name="trash" size={14} />
                  </button>
                  <Toggle checked={regle.enabled} onChange={() => basculer(regle)} label={regle.name} />
                </div>

                <h3 className="rule-title">{regle.name}</h3>
                <p className="rule-summary">{regle.summary}</p>

                <div className="rule-line">
                  <Icon name={evenement.icone} size={12} />
                  <span>{evenement.libelle}</span>
                </div>

                <div className="rule-actions">
                  {regle.actions.map((action, index) => (
                    <span className="action-tag" key={index}>
                      <Icon name={action.type === "prioriser" ? "flag" : "bell"} size={11} />
                      {action.type === "notifier"
                        ? `${action.canal} → ${action.destinataire}`
                        : `priorité ${action.priorite}`}
                    </span>
                  ))}
                </div>

                <div className="rule-foot">
                  <span className="rule-enable">
                    <span className={`big-dot ${regle.enabled ? "on" : ""}`} style={{ width: 6, height: 6, flexBasis: 6 }} />
                    {regle.enabled ? t("common.active") : t("common.inactive")}
                  </span>
                  <span className="rule-couleur">{regle.popup_status}</span>
                </div>
              </article>
            );
          })}
        </div>
      )}

      <RuleForm
        open={ajout || Boolean(editee)}
        regle={editee}
        onClose={() => { setAjout(false); setEditee(null); }}
        onEnregistre={() => {
          toast(editee ? "Règle modifiée." : "Règle ajoutée.");
          setAjout(false);
          setEditee(null);
          refresh();
        }}
      />

      <Modal
        open={Boolean(suppression)}
        onClose={() => setSuppression(null)}
        title="Supprimer la règle"
        subtitle={suppression ? `${suppression.code} · ${suppression.name}` : ""}
        footer={
          <>
            <button type="button" className="btn btn-ghost" onClick={() => setSuppression(null)}>Annuler</button>
            <button type="button" className="btn btn-danger" onClick={supprimer} disabled={suppressionEnCours}>
              <Icon name="trash" size={14} />
              {suppressionEnCours ? "Suppression…" : "Supprimer"}
            </button>
          </>
        }
      >
        <p className="text-sm">
          Cette règle ne sera plus évaluée. Les lignes déjà écrites dans le journal sont conservées.
        </p>
      </Modal>
    </>
  );
}
