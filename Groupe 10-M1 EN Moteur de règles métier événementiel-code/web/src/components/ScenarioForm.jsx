import React, { useEffect, useState } from "react";
import Icon from "./Icon";
import { Field, Modal } from "./ui";
import { api } from "../lib/api";

const CHAMPS = {
  commande_importante: [
    { cle: "montant", label: "Montant (Ar)", type: "number" },
    { cle: "articles", label: "Nombre d'articles", type: "number" },
    { cle: "canal", label: "Canal", type: "select", options: ["en ligne", "mobile", "boutique", "partenaire"] },
    { cle: "segment", label: "Segment du client", type: "select", options: ["standard", "prioritaire"] },
  ],
  client_prioritaire: [
    { cle: "montant", label: "Montant (Ar)", type: "number" },
    { cle: "articles", label: "Nombre d'articles", type: "number" },
    { cle: "canal", label: "Canal", type: "select", options: ["en ligne", "mobile", "boutique", "partenaire"] },
    { cle: "segment", label: "Segment du client", type: "select", options: ["standard", "prioritaire"] },
  ],
  annulation: [
    { cle: "reference", label: "Référence de la commande", type: "text",
      hint: "Laisser vide pour annuler la dernière commande créée ou confirmée." },
  ],
  stock_faible: [
    { cle: "code_produit", label: "Code produit", type: "text" },
    { cle: "produit", label: "Produit", type: "text" },
    { cle: "disponible", label: "Quantité disponible", type: "number" },
    { cle: "seuil_minimum", label: "Seuil minimum", type: "number" },
    { cle: "entrepot", label: "Entrepôt", type: "text" },
  ],
  paiement_recu: [
    { cle: "facture", label: "Numéro de facture", type: "text" },
    { cle: "reference", label: "Référence de commande", type: "text" },
    { cle: "montant", label: "Montant (Ar)", type: "number" },
    { cle: "client_nom", label: "Nom du client", type: "text" },
  ],
  alerte_critique: [
    { cle: "code", label: "Code de l'alerte", type: "text" },
    { cle: "gravite", label: "Gravité", type: "select", options: ["critique", "avertissement", "information"] },
    { cle: "service", label: "Service concerné", type: "text" },
    { cle: "message", label: "Message", type: "textarea" },
  ],
};

export default function ScenarioForm({ open, scenario, onClose, onEnregistre }) {
  const [libelle, setLibelle] = useState("");
  const [description, setDescription] = useState("");
  const [params, setParams] = useState({});
  const [erreur, setErreur] = useState("");
  const [envoi, setEnvoi] = useState(false);

  useEffect(() => {
    if (open && scenario) {
      setLibelle(scenario.libelle || "");
      setDescription(scenario.description || "");
      setParams({ ...(scenario.params || {}) });
      setErreur("");
      setEnvoi(false);
    }
  }, [open, scenario]);

  const champs = scenario ? CHAMPS[scenario.id] || [] : [];

  const envoyer = async () => {
    if (libelle.trim().length < 2) return setErreur("Donnez un libellé au scénario.");
    setEnvoi(true);
    setErreur("");
    try {
      const resultat = await api(`/api/scenarios/${scenario.id}`, {
        method: "PUT",
        body: { libelle: libelle.trim(), description: description.trim(), params },
      });
      onEnregistre?.(resultat);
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
      title="Modifier le scénario"
      subtitle={scenario ? `${scenario.regle} · ${scenario.id}` : ""}
      wide
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose}>Annuler</button>
          <button type="button" className="btn btn-primary" onClick={envoyer} disabled={envoi}>
            <Icon name="check" size={14} />
            {envoi ? "Enregistrement…" : "Enregistrer"}
          </button>
        </>
      }
    >
      <div className="stack">
        <div className="form-grid">
          <Field label="Libellé" className="span-2">
            <input value={libelle} onChange={(evenement) => setLibelle(evenement.target.value)} maxLength={80} />
          </Field>
          <Field label="Description" className="span-2">
            <textarea rows={3} value={description} onChange={(evenement) => setDescription(evenement.target.value)} maxLength={300} />
          </Field>
        </div>

        <div className="form-section">
          <div className="form-section-title">Valeurs utilisées par le scénario</div>
          <div className="form-grid">
            {champs.map((champ) => (
              <Field label={champ.label} hint={champ.hint} key={champ.cle} className={champ.type === "textarea" ? "span-2" : ""}>
                {champ.type === "select" ? (
                  <select
                    value={params[champ.cle] ?? ""}
                    onChange={(evenement) => setParams((actuel) => ({ ...actuel, [champ.cle]: evenement.target.value }))}
                  >
                    {champ.options.map((option) => <option value={option} key={option}>{option}</option>)}
                  </select>
                ) : champ.type === "textarea" ? (
                  <textarea
                    rows={3}
                    value={params[champ.cle] ?? ""}
                    onChange={(evenement) => setParams((actuel) => ({ ...actuel, [champ.cle]: evenement.target.value }))}
                  />
                ) : (
                  <input
                    type={champ.type}
                    value={params[champ.cle] ?? ""}
                    onChange={(evenement) => setParams((actuel) => ({ ...actuel, [champ.cle]: evenement.target.value }))}
                  />
                )}
              </Field>
            ))}
          </div>
        </div>

        {erreur && <div className="form-error">{erreur}</div>}
      </div>
    </Modal>
  );
}
