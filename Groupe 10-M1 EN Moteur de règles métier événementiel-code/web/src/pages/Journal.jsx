import React, { useEffect, useMemo, useState } from "react";
import Icon from "../components/Icon";
import { Card, Chip, ConditionTrace, EmptyState, Modal, PageHeader, Skeleton, useToast } from "../components/ui";
import { useApi } from "../lib/hooks";
import { useI18n } from "../lib/i18n";
import { useLive } from "../lib/live";
import { api, toQuery } from "../lib/api";
import { fmtDateTime, timeAgo } from "../lib/format";
import { metaEvenement, resumeDonnees, iconeAction } from "../lib/events";

const LIMITE = 25;

export default function Journal() {
  const { t, lang } = useI18n();
  const { tick } = useLive();
  const toast = useToast();
  const [type, setType] = useState("");
  const [regle, setRegle] = useState("");
  const [resultat, setResultat] = useState("");
  const [recherche, setRecherche] = useState("");
  const [requete, setRequete] = useState("");
  const [page, setPage] = useState(0);
  const [ouverts, setOuverts] = useState(new Set());
  const [coches, setCoches] = useState(new Set());
  const [suppression, setSuppression] = useState(false);
  const [suppressionEnCours, setSuppressionEnCours] = useState(false);

  useEffect(() => {
    const minuterie = setTimeout(() => {
      setRequete(recherche.trim());
      setPage(0);
    }, 300);
    return () => clearTimeout(minuterie);
  }, [recherche]);

  useEffect(() => {
    setCoches(new Set());
  }, [type, regle, resultat, page, requete]);

  const meta = useApi("/api/meta");
  const regles = useApi("/api/rules", [tick]);
  const chemin = `/api/journal${toQuery({
    event_type: type,
    status: resultat,
    rule_code: regle,
    q: requete,
    limit: LIMITE,
    offset: page * LIMITE,
  })}`;
  const { data, loading, error, refresh } = useApi(chemin, [tick]);

  const total = data?.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / LIMITE));
  const types = useMemo(() => meta.data?.event_types || [], [meta.data]);

  const basculer = (id) => {
    setOuverts((actuels) => {
      const suivants = new Set(actuels);
      if (suivants.has(id)) suivants.delete(id);
      else suivants.add(id);
      return suivants;
    });
  };

  const basculerCoche = (id) => {
    setCoches((actuels) => {
      const suivants = new Set(actuels);
      if (suivants.has(id)) suivants.delete(id);
      else suivants.add(id);
      return suivants;
    });
  };

  const toutCocher = () => {
    const ids = (data?.items || []).map((ligne) => ligne.id);
    setCoches((actuels) => (actuels.size === ids.length ? new Set() : new Set(ids)));
  };

  const supprimer = async () => {
    setSuppressionEnCours(true);
    try {
      await api("/api/journal/delete", { method: "POST", body: { ids: [...coches] } });
      toast("Lignes de journal supprimées.");
      setCoches(new Set());
      setSuppression(false);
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
        title={t("journal.title")}
        subtitle={t("journal.subtitle")}
        actions={
          <a className="btn btn-ghost" href="/api/journal.csv" download>
            <Icon name="download" size={15} />
            {t("journal.export")}
          </a>
        }
      />

      <Card flush>
        <div className="toolbar toolbar-pad">
          <div className="search-box">
            <Icon name="search" size={15} />
            <input
              type="search"
              placeholder={t("journal.searchPlaceholder")}
              value={recherche}
              onChange={(evenement) => setRecherche(evenement.target.value)}
            />
          </div>
          <select className="filter-select" value={type} onChange={(evenement) => { setType(evenement.target.value); setPage(0); }}>
            <option value="">{t("common.all")} · {t("journal.eventFilter")}</option>
            {types.map((element) => (
              <option value={element} key={element}>{metaEvenement(element).libelle}</option>
            ))}
          </select>
          <select className="filter-select" value={regle} onChange={(evenement) => { setRegle(evenement.target.value); setPage(0); }}>
            <option value="">{t("common.all")} · {t("journal.ruleFilter")}</option>
            {(regles.data?.items || []).map((element) => (
              <option value={element.code} key={element.code}>{element.code} — {element.name}</option>
            ))}
          </select>
          <select className="filter-select" value={resultat} onChange={(evenement) => { setResultat(evenement.target.value); setPage(0); }}>
            <option value="">{t("journal.allResults")}</option>
            <option value="declenchee">{t("journal.triggered")}</option>
            <option value="ignoree">{t("journal.skipped")}</option>
            <option value="echec">{t("journal.failed")}</option>
          </select>
          <span className="pill-count">{total} {t("common.total")}</span>
          {!!coches.size && (
            <button type="button" className="btn btn-danger btn-sm" onClick={() => setSuppression(true)}>
              <Icon name="trash" size={13} />
              Supprimer ({coches.size})
            </button>
          )}
        </div>

        {error && <div className="form-error" style={{ margin: "0 20px 14px" }}>{error.message}</div>}
        {loading && !data ? (
          <Skeleton rows={7} />
        ) : !data?.items?.length ? (
          <EmptyState icon="list" title={t("journal.empty")} />
        ) : (
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  <th>{t("journal.time")}</th>
                  <th>{t("journal.event")}</th>
                  <th>{t("journal.rule")}</th>
                  <th>{t("journal.result")}</th>
                  <th className="num">{t("journal.delay")}</th>
                  <th />
                  <th style={{ width: 34 }}>
                    <input
                      type="checkbox"
                      aria-label="Tout sélectionner"
                      checked={(data?.items || []).length > 0 && coches.size === (data?.items || []).length}
                      onChange={toutCocher}
                    />
                  </th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((ligne) => {
                  const evenement = metaEvenement(ligne.event_type);
                  const ouvert = ouverts.has(ligne.id);
                  return (
                    <React.Fragment key={ligne.id}>
                      <tr className="row-click" onClick={() => basculer(ligne.id)}>
                        <td className="nowrap">
                          <div className="cell-strong">{fmtDateTime(ligne.created_at, lang)}</div>
                          <div className="cell-sub">{timeAgo(ligne.created_at, lang, t)}</div>
                        </td>
                        <td>
                          <div className="type-cell">
                            <span className={`type-icon ${evenement.ton}`}>
                              <Icon name={evenement.icone} size={14} />
                            </span>
                            <div>
                              <div className="type-name">{evenement.libelle}</div>
                              <div className="type-sub mono">{ligne.event_source}</div>
                            </div>
                          </div>
                        </td>
                        <td>
                          <div className="row" style={{ gap: 7 }}>
                            <span className="rule-dot" style={{ background: ligne.rule_color || "#98a2b3" }} />
                            <div>
                              <div className="cell-strong">{ligne.rule_name}</div>
                              <div className="cell-sub mono">{ligne.rule_code}</div>
                            </div>
                          </div>
                        </td>
                        <td>
                          <Chip
                            tone={ligne.status === "declenchee" ? "success" : ligne.status === "echec" ? "danger" : "neutral"}
                            dot
                          >
                            {ligne.status === "declenchee"
                              ? t("journal.triggered")
                              : ligne.status === "echec"
                                ? t("journal.failed")
                                : t("journal.skipped")}
                          </Chip>
                        </td>
                        <td className="num muted">{ligne.duration_ms.toFixed(0)} ms</td>
                        <td style={{ width: 34 }}>
                          <span style={{ display: "inline-flex", transform: ouvert ? "rotate(180deg)" : "none", transition: "transform .15s" }}>
                            <Icon name="chevronDown" size={14} />
                          </span>
                        </td>
                        <td style={{ width: 34 }} onClick={(evenement) => evenement.stopPropagation()}>
                          <input
                            type="checkbox"
                            aria-label={`Sélectionner la ligne ${ligne.id}`}
                            checked={coches.has(ligne.id)}
                            onChange={() => basculerCoche(ligne.id)}
                          />
                        </td>
                      </tr>
                      {ouvert && (
                        <tr className="row-detail">
                          <td colSpan={7}>
                            <div className="journal-detail">
                              <div>
                                <div className="section-label">{t("journal.trace")}</div>
                                <div className="journal-trace">
                                  <ConditionTrace node={ligne.trace} />
                                </div>
                                <div className="meta-grid" style={{ marginTop: 14 }}>
                                  <div className="meta-item">
                                    <div className="meta-label">{t("journal.duration")}</div>
                                    <div className="meta-value">{ligne.duration_ms.toFixed(2)} ms</div>
                                  </div>
                                  <div className="meta-item">
                                    <div className="meta-label">Événement</div>
                                    <div className="meta-value mono" style={{ fontSize: 10 }}>{ligne.event_id}</div>
                                  </div>
                                </div>
                              </div>
                              <div>
                                <div className="section-label">{t("journal.actionsDone")}</div>
                                {!ligne.action_results?.length && !ligne.notifications?.length ? (
                                  <p className="text-sm muted">{t("journal.noAction")}</p>
                                ) : (
                                  <div className="stack">
                                    {ligne.notifications?.map((notification) => (
                                      <div className="notif" key={`n-${notification.id}`}>
                                        <span className="notif-icon">
                                          <Icon name={notification.channel === "courriel" ? "mail" : notification.channel === "sms" ? "sms" : "monitor"} size={13} />
                                        </span>
                                        <div className="notif-body">
                                          <div className="notif-subject">{notification.subject}</div>
                                          <div className="notif-meta">{notification.channel} → {notification.recipient}</div>
                                          <div className="notif-message">{notification.message}</div>
                                        </div>
                                      </div>
                                    ))}
                                    {ligne.action_results
                                      .filter((action) => action.type !== "notifier")
                                      .map((action, index) => (
                                        <div className="notif" key={`a-${index}`}>
                                          <span className="notif-icon"><Icon name={iconeAction(action.type)} size={13} /></span>
                                          <div className="notif-body">
                                            <div className="notif-subject">
                                              {action.type}
                                              <Chip tone={action.status === "echec" ? "danger" : "success"} className="ml">
                                                {action.status}
                                              </Chip>
                                            </div>
                                            <div className="notif-message">{action.detail}</div>
                                          </div>
                                        </div>
                                      ))}
                                  </div>
                                )}
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        <div className="pager">
          <span>
            {total > 0 ? `${page * LIMITE + 1}–${Math.min(total, (page + 1) * LIMITE)}` : "0"} {t("common.of")} {total}
          </span>
          <div className="pager-btns">
            <button type="button" className="btn btn-ghost btn-sm" disabled={page === 0} onClick={() => setPage((valeur) => valeur - 1)}>
              {t("common.previous")}
            </button>
            <button type="button" className="btn btn-ghost btn-sm" disabled={page + 1 >= pages} onClick={() => setPage((valeur) => valeur + 1)}>
              {t("common.next")}
            </button>
          </div>
        </div>
      </Card>

      <Modal
        open={suppression}
        onClose={() => setSuppression(false)}
        title="Supprimer les lignes du journal"
        subtitle={`${coches.size} ligne(s) sélectionnée(s)`}
        footer={
          <>
            <button type="button" className="btn btn-ghost" onClick={() => setSuppression(false)}>Annuler</button>
            <button type="button" className="btn btn-danger" onClick={supprimer} disabled={suppressionEnCours}>
              <Icon name="trash" size={14} />
              {suppressionEnCours ? "Suppression…" : "Supprimer"}
            </button>
          </>
        }
      >
        <p className="text-sm">
          Les lignes de journal disparaissent, mais les événements correspondants restent dans la page Événements.
        </p>
      </Modal>
    </>
  );
}
