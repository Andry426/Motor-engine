import React, { useEffect, useMemo, useState } from "react";
import Icon from "../components/Icon";
import {
  Card,
  Chip,
  ConditionTrace,
  Drawer,
  EmptyState,
  EventStatusChip,
  Field,
  JsonBlock,
  Loading,
  Modal,
  PageHeader,
  Skeleton,
  useToast,
} from "../components/ui";
import { useApi } from "../lib/hooks";
import { useI18n } from "../lib/i18n";
import { useLive } from "../lib/live";
import { api, toQuery } from "../lib/api";
import { fmtDateTime, fmtFullTime, formatDelay, jsonPretty, timeAgo } from "../lib/format";
import { metaEvenement, resumeDonnees } from "../lib/events";
import { TYPES_MODELE, modelePour } from "../lib/templates";

const LIMITE = 20;

export default function Events() {
  const { t, lang } = useI18n();
  const { tick } = useLive();
  const toast = useToast();
  const [type, setType] = useState("");
  const [statut, setStatut] = useState("");
  const [recherche, setRecherche] = useState("");
  const [requete, setRequete] = useState("");
  const [page, setPage] = useState(0);
  const [selection, setSelection] = useState(null);
  const [creation, setCreation] = useState(false);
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
  }, [type, statut, page, requete]);

  const chemin = `/api/events${toQuery({
    event_type: type,
    status: statut,
    q: requete,
    limit: LIMITE,
    offset: page * LIMITE,
  })}`;
  const { data, loading, error, refresh } = useApi(chemin, [tick]);
  const meta = useApi("/api/meta");
  const types = useMemo(
    () => [...new Set([...(meta.data?.event_types || []), ...TYPES_MODELE])],
    [meta.data],
  );

  const total = data?.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / LIMITE));

  const basculerCoche = (id) => {
    setCoches((actuels) => {
      const suivants = new Set(actuels);
      if (suivants.has(id)) suivants.delete(id);
      else suivants.add(id);
      return suivants;
    });
  };

  const toutCocher = () => {
    const ids = (data?.items || []).map((evenement) => evenement.id);
    setCoches((actuels) => (actuels.size === ids.length ? new Set() : new Set(ids)));
  };

  const supprimer = async () => {
    setSuppressionEnCours(true);
    try {
      await api("/api/events/delete", { method: "POST", body: { ids: [...coches] } });
      toast("Événements supprimés.");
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
        title={t("events.title")}
        subtitle={t("events.subtitle")}
        actions={
          <>
            <button type="button" className="btn btn-ghost" onClick={() => refresh()}>
              <Icon name="refresh" size={15} />
              {t("common.refresh")}
            </button>
            <button type="button" className="btn btn-primary" onClick={() => setCreation(true)}>
              <Icon name="plus" size={15} />
              {t("events.inject")}
            </button>
          </>
        }
      />

      <Card flush>
        <div className="toolbar toolbar-pad">
          <div className="search-box">
            <Icon name="search" size={15} />
            <input
              type="search"
              placeholder={t("events.searchPlaceholder")}
              value={recherche}
              onChange={(evenement) => setRecherche(evenement.target.value)}
            />
          </div>
          <select className="filter-select" value={type} onChange={(evenement) => { setType(evenement.target.value); setPage(0); }}>
            <option value="">{t("common.all")} · {t("events.filterType")}</option>
            {types.map((element) => (
              <option value={element} key={element}>{metaEvenement(element).libelle}</option>
            ))}
          </select>
          <select className="filter-select" value={statut} onChange={(evenement) => { setStatut(evenement.target.value); setPage(0); }}>
            <option value="">{t("common.all")} · {t("events.filterStatus")}</option>
            <option value="en_attente">En attente</option>
            <option value="traite">Traité</option>
            <option value="echec">Échec</option>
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
          <Skeleton rows={6} />
        ) : !data?.items?.length ? (
          <EmptyState icon="bolt" title={t("events.empty")} />
        ) : (
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  <th>{t("events.time")}</th>
                  <th>{t("events.type")}</th>
                  <th>{t("events.rules")}</th>
                  <th>{t("events.status")}</th>
                  <th className="num">{t("events.duration")}</th>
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
                {data.items.map((evenement) => {
                  const metaItem = metaEvenement(evenement.type);
                  return (
                    <tr className="row-click" key={evenement.id} onClick={() => setSelection(evenement.id)}>
                      <td className="nowrap">
                        <div className="cell-strong">{fmtDateTime(evenement.received_at, lang)}</div>
                        <div className="cell-sub">{timeAgo(evenement.received_at, lang, t)}</div>
                      </td>
                      <td>
                        <div className="type-cell">
                          <span className={`type-icon ${metaItem.ton}`}>
                            <Icon name={metaItem.icone} size={14} />
                          </span>
                          <div style={{ minWidth: 0 }}>
                            <div className="type-name">{metaItem.libelle}</div>
                            <div className="type-sub">{resumeDonnees(evenement.payload)}</div>
                          </div>
                        </div>
                      </td>
                      <td>
                        {evenement.triggered > 0 ? (
                          <Chip tone="accent">{evenement.triggered} / {evenement.evaluations}</Chip>
                        ) : (
                          <span className="muted text-xs">0 / {evenement.evaluations}</span>
                        )}
                      </td>
                      <td><EventStatusChip status={evenement.status} /></td>
                      <td className="num muted">
                        {evenement.duration_ms != null ? `${evenement.duration_ms.toFixed(0)} ms` : "—"}
                      </td>
                      <td style={{ width: 36 }}><Icon name="chevronRight" size={14} /></td>
                      <td style={{ width: 34 }} onClick={(clic) => clic.stopPropagation()}>
                        <input
                          type="checkbox"
                          aria-label={`Sélectionner l'événement ${evenement.id}`}
                          checked={coches.has(evenement.id)}
                          onChange={() => basculerCoche(evenement.id)}
                        />
                      </td>
                    </tr>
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
        title="Supprimer les événements"
        subtitle={`${coches.size} événement(s) sélectionné(s)`}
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
          Les événements et leurs lignes de journal associées seront supprimés définitivement.
        </p>
      </Modal>

      <DetailEvenement identifiant={selection} onClose={() => setSelection(null)} />
      <CreationEvenement
        ouvert={creation}
        onClose={() => setCreation(false)}
        types={types}
        onCree={() => {
          setCreation(false);
          toast(t("events.sent"));
          setTimeout(refresh, 500);
        }}
      />
    </>
  );
}

function DetailEvenement({ identifiant, onClose }) {
  const { t, lang } = useI18n();
  const { data, loading, error } = useApi(identifiant ? `/api/events/${identifiant}` : null, [identifiant]);
  const evenement = data?.event;

  return (
    <Drawer
      open={Boolean(identifiant)}
      onClose={onClose}
      title={t("events.detailTitle")}
      subtitle={evenement ? metaEvenement(evenement.type).libelle : undefined}
      footer={<button type="button" className="btn btn-ghost" onClick={onClose}>{t("common.close")}</button>}
    >
      {loading && !data ? (
        <Loading />
      ) : error ? (
        <div className="form-error">{error.message}</div>
      ) : evenement ? (
        <>
          <div className="meta-grid">
            <div className="meta-item">
              <div className="meta-label">{t("events.receivedAt")}</div>
              <div className="meta-value">{fmtFullTime(evenement.received_at, lang)}</div>
            </div>
            <div className="meta-item">
              <div className="meta-label">{t("events.processedAt")}</div>
              <div className="meta-value">{evenement.processed_at ? fmtFullTime(evenement.processed_at, lang) : "—"}</div>
            </div>
            <div className="meta-item">
              <div className="meta-label">{t("events.source")}</div>
              <div className="meta-value"><Chip tone="neutral">{evenement.source}</Chip></div>
            </div>
            {evenement.order_id && (
              <div className="meta-item">
                <div className="meta-label">Commande liée</div>
                <div className="meta-value">
                  <Chip tone="accent">#{evenement.order_id} · {evenement.payload?.reference || "—"}</Chip>
                </div>
              </div>
            )}
            <div className="meta-item">
              <div className="meta-label">{t("events.status")}</div>
              <div className="meta-value"><EventStatusChip status={evenement.status} /></div>
            </div>
          </div>

          <div className="section-label">{t("events.payload")}</div>
          <JsonBlock value={evenement.payload} />

          <div className="section-label">
            {t("events.decisions")}
            <span className="pill-count">
              {t("events.triggeredCount", { n: data.executions.filter((execution) => execution.matched).length })}
            </span>
          </div>
          {!data.executions.length ? (
            <EmptyState icon="sliders" title={t("events.noDecision")} />
          ) : (
            <div className="timeline">
              {data.executions.map((execution) => (
                <div className="timeline-item" key={execution.id}>
                  <span
                    className={`timeline-dot ${execution.matched ? "matched" : "skipped"}`}
                    style={execution.rule_color ? { background: `${execution.rule_color}1f`, color: execution.rule_color, borderColor: `${execution.rule_color}55` } : undefined}
                  >
                    <Icon name={execution.matched ? "check" : "x"} size={11} />
                  </span>
                  <div className="timeline-content">
                    <div className="timeline-title">
                      <span className="mono">{execution.rule_code}</span>
                      <span>{execution.rule_name}</span>
                      <span className={`chip ${execution.matched ? "chip-success" : "chip-neutral"}`}>
                        {execution.matched ? t("journal.triggered") : t("journal.skipped")}
                      </span>
                    </div>
                    <div className="timeline-meta">
                      <span>{execution.duration_ms.toFixed(0)} ms</span>
                      {execution.matched && execution.rule_delay != null && (
                        <span>délai {formatDelay(execution.rule_delay)}</span>
                      )}
                    </div>
                    {execution.matched && (
                      <div className="timeline-trace">
                        <ConditionTrace node={execution.trace} />
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}

          {data.notifications.length > 0 && (
            <>
              <div className="section-label">{t("events.notifications")}</div>
              {data.notifications.map((notification) => (
                <div className="notif" key={notification.id}>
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
            </>
          )}
        </>
      ) : null}
    </Drawer>
  );
}

const CHAMPS_EVENEMENT = {
  "commande.creee": [
    { cle: "reference", label: "Référence", type: "text" },
    { cle: "montant", label: "Montant (Ar)", type: "number" },
    { cle: "nombre_articles", label: "Nombre d'articles", type: "number" },
    { cle: "canal", label: "Canal", type: "select", options: ["en ligne", "mobile", "boutique", "partenaire"] },
    { cle: "statut", label: "Statut", type: "select", options: ["creee"] },
    { cle: "devise", label: "Devise", type: "text" },
    { cle: "client.nom", label: "Nom du client", type: "text" },
    { cle: "client.segment", label: "Segment", type: "select", options: ["standard", "prioritaire"] },
    { cle: "client.ville", label: "Point de vente", type: "select", options: ["Antananarivo", "Antsirabe", "Toamasina"] },
  ],
  "commande.statut.change": [
    { cle: "reference", label: "Référence", type: "text" },
    { cle: "ancien_statut", label: "Ancien statut", type: "select", options: ["creee", "confirmee", "expediee", "livree", "annulee"] },
    { cle: "statut", label: "Nouveau statut", type: "select", options: ["confirmee", "expediee", "livree", "annulee"] },
    { cle: "montant", label: "Montant (Ar)", type: "number" },
    { cle: "client.nom", label: "Nom du client", type: "text" },
    { cle: "client.segment", label: "Segment", type: "select", options: ["standard", "prioritaire"] },
  ],
  "stock.faible": [
    { cle: "code_produit", label: "Code produit", type: "text" },
    { cle: "produit", label: "Produit", type: "text" },
    { cle: "disponible", label: "Quantité disponible", type: "number" },
    { cle: "seuil_minimum", label: "Seuil minimum", type: "number" },
    { cle: "entrepot", label: "Point de vente", type: "select", options: ["Antananarivo", "Antsirabe", "Toamasina"] },
  ],
  "paiement.recu": [
    { cle: "facture", label: "Numéro de facture", type: "text" },
    { cle: "reference", label: "Référence de commande", type: "text" },
    { cle: "montant", label: "Montant (Ar)", type: "number" },
    { cle: "client.nom", label: "Nom du client", type: "text" },
  ],
  "alerte.critique": [
    { cle: "code", label: "Code de l'alerte", type: "text" },
    { cle: "gravite", label: "Gravité", type: "select", options: ["critique", "avertissement", "information"] },
    { cle: "service", label: "Service concerné", type: "text" },
    { cle: "message", label: "Message", type: "textarea" },
  ],
  "fichier.depose": [
    { cle: "nom_fichier", label: "Nom du fichier", type: "text" },
    { cle: "lignes", label: "Nombre de lignes", type: "number" },
    { cle: "source", label: "Source", type: "text" },
  ],
};

function aplatir(valeur, prefixe = "") {
  const sortie = {};
  for (const [cle, contenu] of Object.entries(valeur || {})) {
    const chemin = prefixe ? `${prefixe}.${cle}` : cle;
    if (contenu && typeof contenu === "object" && !Array.isArray(contenu)) {
      Object.assign(sortie, aplatir(contenu, chemin));
    } else {
      sortie[chemin] = Array.isArray(contenu) ? JSON.stringify(contenu) : contenu;
    }
  }
  return sortie;
}

function construire(plat, champs = []) {
  const nombres = new Set(champs.filter((champ) => champ.type === "number").map((champ) => champ.cle));
  const sortie = {};
  for (const [chemin, valeur] of Object.entries(plat)) {
    const parties = chemin.split(".");
    let courant = sortie;
    parties.forEach((partie, index) => {
      if (index === parties.length - 1) {
        courant[partie] = nombres.has(chemin) && String(valeur).trim() !== "" ? Number(valeur) : valeur;
      } else {
        courant[partie] = courant[partie] || {};
        courant = courant[partie];
      }
    });
  }
  return sortie;
}

function CreationEvenement({ ouvert, onClose, types, onCree }) {
  const { t } = useI18n();
  const [type, setType] = useState("commande.creee");
  const [mode, setMode] = useState("form");
  const [donnees, setDonnees] = useState(aplatir(modelePour("commande.creee")));
  const [contenu, setContenu] = useState(jsonPretty(modelePour("commande.creee")));
  const [erreur, setErreur] = useState(null);
  const [envoi, setEnvoi] = useState(false);

  const choisir = (nouveau) => {
    const modele = modelePour(nouveau);
    setType(nouveau);
    setDonnees(aplatir(modele));
    setContenu(jsonPretty(modele));
    setErreur(null);
  };

  const choisirMode = (nouveau) => {
    if (nouveau === mode) return;
    if (nouveau === "json") {
      setContenu(jsonPretty(construire(donnees, champs)));
      setErreur(null);
      setMode("json");
      return;
    }
    try {
      const objet = JSON.parse(contenu);
      if (!objet || typeof objet !== "object" || Array.isArray(objet)) {
        throw new Error("Le contenu doit être un objet JSON.");
      }
      setDonnees(aplatir(objet));
      setErreur(null);
      setMode("form");
    } catch (exception) {
      setErreur(`JSON invalide : ${exception.message}`);
    }
  };

  const chargerFichier = async (evenementFichier) => {
    const fichier = evenementFichier.target.files?.[0];
    if (!fichier) return;
    try {
      const texte = await fichier.text();
      JSON.parse(texte);
      setContenu(texte);
      setMode("json");
      setErreur(null);
    } catch (exception) {
      setErreur(`Fichier JSON invalide : ${exception.message}`);
    }
  };

  const envoyer = async () => {
    let payload;
    try {
      payload = mode === "form" ? construire(donnees, champs) : JSON.parse(contenu);
    } catch (exception) {
      setErreur(t("events.invalidJson", { message: exception.message }));
      return;
    }
    setEnvoi(true);
    setErreur(null);
    try {
      await api("/api/events", { method: "POST", body: { type, payload, source: "interface" } });
      onCree();
    } catch (exception) {
      setErreur(exception.message);
    } finally {
      setEnvoi(false);
    }
  };

  const champs = CHAMPS_EVENEMENT[type] || [];

  return (
    <Modal
      open={ouvert}
      onClose={onClose}
      title={t("events.injectTitle")}
      subtitle={t("events.injectSubtitle")}
      wide
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose}>{t("common.cancel")}</button>
          <button type="button" className="btn btn-primary" onClick={envoyer} disabled={envoi}>
            <Icon name="send" size={14} />
            {envoi ? t("common.loading") : t("events.inject")}
          </button>
        </>
      }
    >
      <div className="stack">
        <Field label={t("events.eventType")}>
          <select value={type} onChange={(evenement) => choisir(evenement.target.value)}>
            {types.map((element) => (
              <option value={element} key={element}>{metaEvenement(element).libelle}</option>
            ))}
          </select>
        </Field>

        <div className="segmented">
          <button type="button" className={mode === "form" ? "is-active" : ""} onClick={() => choisirMode("form")}>
            Formulaire
          </button>
          <button type="button" className={mode === "json" ? "is-active" : ""} onClick={() => choisirMode("json")}>
            JSON / fichier
          </button>
        </div>

        {mode === "form" ? (
          <div className="form-grid">
            {champs.map((champ) => (
              <Field
                label={champ.label}
                key={champ.cle}
                className={champ.type === "textarea" ? "span-2" : ""}
              >
                {champ.type === "select" ? (
                  <select
                    value={donnees[champ.cle] ?? ""}
                    onChange={(evenementChamp) => setDonnees((actuel) => ({ ...actuel, [champ.cle]: evenementChamp.target.value }))}
                  >
                    {champ.options.map((option) => <option value={option} key={option}>{option}</option>)}
                  </select>
                ) : champ.type === "textarea" ? (
                  <textarea
                    rows={3}
                    value={donnees[champ.cle] ?? ""}
                    onChange={(evenementChamp) => setDonnees((actuel) => ({ ...actuel, [champ.cle]: evenementChamp.target.value }))}
                  />
                ) : (
                  <input
                    type={champ.type}
                    value={donnees[champ.cle] ?? ""}
                    onChange={(evenementChamp) => setDonnees((actuel) => ({ ...actuel, [champ.cle]: evenementChamp.target.value }))}
                  />
                )}
              </Field>
            ))}
          </div>
        ) : (
          <>
            <Field label="Fichier JSON" hint="Sélectionnez un fichier .json ou collez son contenu ci-dessous.">
              <input type="file" accept="application/json,.json" onChange={chargerFichier} />
            </Field>
            <Field label={t("events.payloadLabel")} hint={t("events.hint")}>
              <textarea rows={12} value={contenu} onChange={(evenementChamp) => setContenu(evenementChamp.target.value)} spellCheck={false} />
            </Field>
          </>
        )}
        {erreur && <div className="form-error">{erreur}</div>}
      </div>
    </Modal>
  );
}
