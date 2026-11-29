import React, { useEffect, useRef, useState } from "react";
import Icon from "./Icon";
import { useI18n } from "../lib/i18n";
import { useLive } from "../lib/live";
import { formatDelay } from "../lib/format";

const DUREE = 7000;

export default function Popups() {
  const { t } = useI18n();
  const { last } = useLive();
  const [elements, setElements] = useState([]);
  const vus = useRef(new Set());
  const minuteries = useRef(new Map());

  const retirer = (id) => {
    setElements((liste) => liste.filter((element) => element.id !== id));
    const minuterie = minuteries.current.get(id);
    if (minuterie) clearTimeout(minuterie);
    minuteries.current.delete(id);
  };

  const ajouter = (element) => {
    setElements((liste) => [...liste.filter((item) => item.id !== element.id), element]);
    const duree = element.pending ? 15000 : DUREE;
    const minuterie = setTimeout(() => retirer(element.id), duree);
    minuteries.current.set(element.id, minuterie);
  };

  useEffect(() => {
    if (!last) return;
    if (last.topic === "event.received") {
      const event = last.data;
      if (vus.current.has(`recu-${event.id}`)) return;
      vus.current.add(`recu-${event.id}`);
      ajouter({
        id: `recu-${event.id}`,
        pending: true,
        titre: t("popups.pendingTitle"),
        statut: event.type,
        message: t("popups.pendingText"),
      });
    }

    if (last.topic === "event.processed") {
      const resultat = last.data;
      vus.current.add(`traite-${resultat.event_id}`);
      setElements((liste) => liste.filter((element) => element.id !== `recu-${resultat.event_id}`));
      for (const execution of resultat.executions || []) {
        if (!execution.popup) continue;
        const identifiant = `regle-${resultat.event_id}-${execution.id}`;
        if (vus.current.has(identifiant)) continue;
        vus.current.add(identifiant);
        ajouter({
          id: identifiant,
          pending: false,
          titre: execution.popup.titre,
          statut: execution.popup.statut,
          message: execution.popup.message,
          couleur: execution.popup.couleur,
          delai: execution.popup.delai_ms,
          code: execution.rule_code,
        });
      }
    }

    if (last.topic === "event.failed") {
      const donnees = last.data;
      setElements((liste) => liste.filter((element) => element.id !== `recu-${donnees.event_id}`));
      ajouter({
        id: `echec-${donnees.event_id}`,
        pending: false,
        titre: "Traitement impossible",
        statut: "Échec",
        message: donnees.error || "L'événement n'a pas pu être traité.",
        couleur: "#b42318",
        delai: 0,
        code: "—",
      });
    }
  }, [last, t]);

  useEffect(() => () => {
    for (const minuterie of minuteries.current.values()) clearTimeout(minuterie);
  }, []);

  return (
    <div className="popup-stack" aria-live="polite">
      {elements.map((element) => (
        <article
          className={`popup ${element.pending ? "popup-pending" : ""}`}
          style={element.couleur ? { "--couleur-popup": element.couleur } : undefined}
          key={element.id}
        >
          <div className="popup-accent" />
          <div className="popup-content">
            <div className="popup-head">
              <span className="popup-icon">
                {element.pending ? <span className="spinner spinner-clair" /> : <Icon name="bell" size={15} />}
              </span>
              <div className="popup-titles">
                <strong>{element.titre}</strong>
                <span>{element.statut}</span>
              </div>
              <button type="button" className="popup-close" onClick={() => retirer(element.id)} aria-label={t("popups.close")}>
                <Icon name="x" size={13} />
              </button>
            </div>
            <p>{element.message}</p>
            <div className="popup-foot">
              <span>
                {element.code}
                {element.delai > 0 ? ` · ${t("popups.delay")} ${formatDelay(element.delai)}` : ""}
              </span>
              {!element.pending && (
                <span className="popup-progress" style={{ animationDuration: `${DUREE}ms` }}>
                  <i />
                </span>
              )}
            </div>
          </div>
        </article>
      ))}
    </div>
  );
}
