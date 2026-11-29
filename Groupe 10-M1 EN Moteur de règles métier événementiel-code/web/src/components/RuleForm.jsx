import React, { useEffect, useMemo, useState } from "react";
import Icon from "./Icon";
import { Field, Modal } from "./ui";
import { api } from "../lib/api";
import { TYPES_EVENEMENT, metaEvenement } from "../lib/events";

const CHAMPS = {
  "commande.creee": ["montant", "nombre_articles", "canal", "statut", "client.segment", "client.ville", "client.nom"],
  "commande.statut.change": ["statut", "ancien_statut", "montant", "client.segment", "client.nom"],
  "stock.faible": ["disponible", "seuil_minimum", "produit", "entrepot"],
  "paiement.recu": ["montant", "facture", "reference", "client.nom"],
  "alerte.critique": ["gravite", "service", "code", "message"],
  "fichier.depose": ["nom_fichier", "lignes", "source"],
};

const OPERATEURS = [
  { valeur: "gt", libelle: "est supérieur à" },
  { valeur: "gte", libelle: "est supérieur ou égal à" },
  { valeur: "lt", libelle: "est inférieur à" },
  { valeur: "lte", libelle: "est inférieur ou égal à" },
  { valeur: "eq", libelle: "est égal à" },
  { valeur: "ne", libelle: "est différent de" },
  { valeur: "contains", libelle: "contient" },
  { valeur: "exists", libelle: "existe" },
];

const COULEURS = ["#d64545", "#7c4dff", "#e8833a", "#e0b400", "#2e9e6b", "#8c1d1d"];

const VIDE = {
  name: "",
  summary: "",
  event_type: "commande.creee",
  field: "montant",
  op: "gt",
  value: "1000000",
  value_field: "",
  color: "#d64545",
  delay_ms: 700,
  popup_title: "",
  popup_status: "Notification envoyée",
  action_type: "notifier",
  canal: "courriel",
  destinataire: "responsable",
  message: "",
  priorite: "haute",
  libelle: "",
};

function valeurComparable(texte) {
  const propre = String(texte || "").trim();
  if (/^-?\d+$/.test(propre)) return Number.parseInt(propre, 10);
  if (/^-?\d+\.\d+$/.test(propre)) return Number.parseFloat(propre);
  return propre;
}

function depuisRegle(regle) {
  const condition = regle?.condition || {};
  const action = regle?.actions?.[0] || {};
  return {
    ...VIDE,
    name: regle?.name || "",
    summary: regle?.summary || "",
    event_type: regle?.event_type || "commande.creee",
    field: condition.field || "montant",
    op: condition.op || "gt",
    value: condition.value ?? "",
    value_field: condition.value_field || "",
    color: regle?.color || "#d64545",
    delay_ms: regle?.delay_ms ?? 700,
    popup_title: regle?.popup_title || "",
    popup_status: regle?.popup_status || "Notification envoyée",
    action_type: action.type || "notifier",
    canal: action.canal || "courriel",
    destinataire: action.destinataire || "responsable",
    message: action.message || "",
    priorite: action.priorite || "haute",
    libelle: action.libelle || "",
  };
}

export default function RuleForm({ open, onClose, onEnregistre, regle = null }) {
  const [form, setForm] = useState(VIDE);
  const [erreur, setErreur] = useState("");
  const [envoi, setEnvoi] = useState(false);

  useEffect(() => {
    if (open) {
      setForm(regle ? depuisRegle(regle) : VIDE);
      setErreur("");
      setEnvoi(false);
    }
  }, [open, regle]);

  const modifier = (champ, valeur) => {
    setForm((actuel) => ({ ...actuel, [champ]: valeur }));
    setErreur("");
  };

  const choisirEvenement = (type) => {
    const champs = CHAMPS[type] || [];
    setForm((actuel) => ({
      ...actuel,
      event_type: type,
      field: champs[0] || "montant",
      popup_title: actuel.popup_title || "",
    }));
  };

  const choisirAction = (type) => {
    const statuts = {
      notifier: "Notification envoyée",
      prioriser: "Priorité appliquée",
      consigner: "Événement consigné",
    };
    setForm((actuel) => ({
      ...actuel,
      action_type: type,
      popup_status: statuts[type],
    }));
  };

  const champs = useMemo(() => CHAMPS[form.event_type] || [], [form.event_type]);
  const evenement = metaEvenement(form.event_type);
  const sansValeur = form.op === "exists";

  const envoyer = async () => {
    if (form.name.trim().length < 2) return setErreur("Donnez un nom à la règle (2 caractères minimum).");
    if (form.summary.trim().length < 2) return setErreur("Ajoutez un résumé court de la règle.");
    if (!form.field.trim()) return setErreur("Indiquez le champ à observer.");
    if (!sansValeur && !String(form.value).trim() && !form.value_field.trim()) {
      return setErreur("Indiquez la valeur à comparer ou un champ de comparaison.");
    }

    const condition = {
      op: form.op,
      field: form.field.trim(),
      ...(sansValeur
        ? { value: true }
        : form.value_field.trim()
          ? { value_field: form.value_field.trim() }
          : { value: valeurComparable(form.value) }),
    };

    let action;
    if (form.action_type === "notifier") {
      action = {
        type: "notifier",
        canal: form.canal,
        destinataire: form.destinataire.trim() || "responsable",
        sujet: form.name.trim(),
        message: form.message.trim() || `${form.name.trim()} : ${evenement.libelle}.`,
      };
    } else if (form.action_type === "prioriser") {
      action = { type: "prioriser", priorite: form.priorite };
    } else {
      action = { type: "consigner", libelle: form.libelle.trim() || form.name.trim() };
    }

    const actions = regle?.actions?.length ? [action, ...regle.actions.slice(1)] : [action];

    const corps = {
      name: form.name.trim(),
      summary: form.summary.trim(),
      description: regle?.description || "",
      event_type: form.event_type,
      condition,
      actions,
      color: form.color,
      delay_ms: Number(form.delay_ms) || 0,
      popup_title: form.popup_title.trim() || form.name.trim(),
      popup_status: form.popup_status.trim() || "Notification envoyée",
      priority: regle?.priority ?? 100,
      enabled: regle?.enabled ?? true,
    };

    setEnvoi(true);
    setErreur("");
    try {
      const enregistree = regle
        ? await api(`/api/rules/${regle.id}`, { method: "PUT", body: corps })
        : await api("/api/rules", { method: "POST", body: corps });
      onEnregistre?.(enregistree);
    } catch (exception) {
      setErreur(exception.message);
    } finally {
      setEnvoi(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={regle ? `Modifier ${regle.code}` : "Ajouter une règle"}
      subtitle={regle ? "Le code et les autres actions éventuelles sont conservés." : "Une condition simple, une action et une fenêtre colorée."}
      wide
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose}>Annuler</button>
          <button type="button" className="btn btn-primary" onClick={envoyer} disabled={envoi}>
            <Icon name={regle ? "check" : "plus"} size={14} />
            {envoi ? "Enregistrement…" : regle ? "Enregistrer" : "Ajouter la règle"}
          </button>
        </>
      }
    >
      <div className="stack">
        <div className="form-section">
          <div className="form-section-title">Quand l'événement arrive</div>
          <div className="form-grid">
            <Field label="Nom de la règle" className="span-2">
              <input
                value={form.name}
                onChange={(evenementChamp) => modifier("name", evenementChamp.target.value)}
                placeholder="Exemple : Commande très urgente"
                maxLength={120}
                autoFocus
              />
            </Field>
            <Field label="Résumé" className="span-2" hint="Une phrase courte, visible sur la carte.">
              <input
                value={form.summary}
                onChange={(evenementChamp) => modifier("summary", evenementChamp.target.value)}
                placeholder="Exemple : prévenir le responsable au-delà de 2 000 000 Ar."
                maxLength={200}
              />
            </Field>
            <Field label="Type d'événement">
              <select value={form.event_type} onChange={(evenementChamp) => choisirEvenement(evenementChamp.target.value)}>
                {Object.keys(TYPES_EVENEMENT).map((type) => (
                  <option value={type} key={type}>{metaEvenement(type).libelle}</option>
                ))}
              </select>
            </Field>
            <Field label="Champ observé" hint="Exemple : montant, client.segment, disponible.">
              <input
                list="champs-regle"
                value={form.field}
                onChange={(evenementChamp) => modifier("field", evenementChamp.target.value)}
                placeholder="montant"
              />
              <datalist id="champs-regle">
                {champs.map((champ) => <option value={champ} key={champ} />)}
              </datalist>
            </Field>
            <Field label="Opérateur">
              <select value={form.op} onChange={(evenementChamp) => modifier("op", evenementChamp.target.value)}>
                {OPERATEURS.map((operateur) => (
                  <option value={operateur.valeur} key={operateur.valeur}>{operateur.libelle}</option>
                ))}
              </select>
            </Field>
            <Field label="Valeur" hint={sansValeur ? "Aucune valeur nécessaire : le champ doit simplement exister." : "Un nombre ou un texte."}>
              <input
                value={sansValeur ? "" : form.value}
                onChange={(evenementChamp) => modifier("value", evenementChamp.target.value)}
                placeholder="1000000"
                disabled={sansValeur}
              />
            </Field>
            <Field label="Ou champ de comparaison" hint="Exemple : seuil_minimum. Prioritaire sur la valeur fixe.">
              <input
                value={sansValeur ? "" : form.value_field}
                onChange={(evenementChamp) => modifier("value_field", evenementChamp.target.value)}
                placeholder="seuil_minimum"
                disabled={sansValeur}
              />
            </Field>
          </div>
        </div>

        <div className="form-section">
          <div className="form-section-title">Alors on agit</div>
          <div className="form-grid">
            <Field label="Action">
              <select value={form.action_type} onChange={(evenementChamp) => choisirAction(evenementChamp.target.value)}>
                <option value="notifier">Notifier</option>
                <option value="prioriser">Prioriser la commande</option>
                <option value="consigner">Consigner dans le journal</option>
              </select>
            </Field>

            {form.action_type === "notifier" && (
              <>
                <Field label="Canal">
                  <select value={form.canal} onChange={(evenementChamp) => modifier("canal", evenementChamp.target.value)}>
                    <option value="courriel">Courriel</option>
                    <option value="tableau">Tableau de bord</option>
                    <option value="sms">Message texte</option>
                    <option value="console">Console</option>
                  </select>
                </Field>
                <Field label="Destinataire">
                  <input
                    value={form.destinataire}
                    onChange={(evenementChamp) => modifier("destinataire", evenementChamp.target.value)}
                    placeholder="responsable"
                  />
                </Field>
                <Field label="Message" className="span-2" hint="Vous pouvez utiliser {reference}, {montant} ou {client.nom}.">
                  <textarea
                    rows={2}
                    value={form.message}
                    onChange={(evenementChamp) => modifier("message", evenementChamp.target.value)}
                    placeholder="La commande {reference} dépasse le seuil."
                  />
                </Field>
              </>
            )}

            {form.action_type === "prioriser" && (
              <Field label="Priorité appliquée" hint="La commande doit être présente dans les données de l'événement.">
                <select value={form.priorite} onChange={(evenementChamp) => modifier("priorite", evenementChamp.target.value)}>
                  <option value="haute">Haute</option>
                  <option value="normale">Normale</option>
                  <option value="basse">Basse</option>
                </select>
              </Field>
            )}

            {form.action_type === "consigner" && (
              <Field label="Libellé consigné" className="span-2">
                <input
                  value={form.libelle}
                  onChange={(evenementChamp) => modifier("libelle", evenementChamp.target.value)}
                  placeholder="Exemple : commande à vérifier manuellement."
                />
              </Field>
            )}
          </div>
        </div>

        <div className="form-section">
          <div className="form-section-title">Fenêtre colorée</div>
          <div className="form-grid">
            <Field label="Titre de la fenêtre">
              <input
                value={form.popup_title}
                onChange={(evenementChamp) => modifier("popup_title", evenementChamp.target.value)}
                placeholder={form.name || "Alerte métier"}
              />
            </Field>
            <Field label="Statut affiché">
              <input
                value={form.popup_status}
                onChange={(evenementChamp) => modifier("popup_status", evenementChamp.target.value)}
                placeholder="Notification envoyée"
              />
            </Field>
            <Field label="Couleur">
              <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
                {COULEURS.map((couleur) => (
                  <button
                    type="button"
                    key={couleur}
                    onClick={() => modifier("color", couleur)}
                    aria-label={`Couleur ${couleur}`}
                    style={{
                      width: 26,
                      height: 26,
                      borderRadius: 7,
                      border: form.color === couleur ? "2px solid #151c26" : "1px solid #d8d0c1",
                      background: couleur,
                    }}
                  />
                ))}
                <input
                  type="color"
                  value={form.color}
                  onChange={(evenementChamp) => modifier("color", evenementChamp.target.value)}
                  style={{ width: 34, height: 30, padding: 2, background: "transparent", border: 0 }}
                  aria-label="Couleur personnalisée"
                />
              </div>
            </Field>
            <Field label="Délai avant la fenêtre" hint="En millisecondes, de 0 à 3 000.">
              <input
                type="number"
                min={0}
                max={3000}
                step={100}
                value={form.delay_ms}
                onChange={(evenementChamp) => modifier("delay_ms", evenementChamp.target.value)}
              />
            </Field>
          </div>
        </div>

        {erreur && <div className="form-error">{erreur}</div>}
      </div>
    </Modal>
  );
}
