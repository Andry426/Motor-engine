export const TYPES_EVENEMENT = {
  "commande.creee": { libelle: "Commande créée", icone: "bag", ton: "accent" },
  "commande.statut.change": { libelle: "Statut de commande", icone: "activity", ton: "info" },
  "stock.faible": { libelle: "Stock faible", icone: "layers", ton: "avertissement" },
  "paiement.recu": { libelle: "Paiement reçu", icone: "wallet", ton: "succes" },
  "alerte.critique": { libelle: "Alerte critique", icone: "alert", ton: "danger" },
  "fichier.depose": { libelle: "Fichier déposé", icone: "folder", ton: "info" },
};

export function metaEvenement(type) {
  return TYPES_EVENEMENT[type] || { libelle: type, icone: "bolt", ton: "neutre" };
}

export function resumeDonnees(donnees = {}) {
  if (!donnees || typeof donnees !== "object") return "—";
  if (donnees.reference && donnees.montant != null) {
    return `${donnees.reference} · ${new Intl.NumberFormat("fr-FR").format(Number(donnees.montant))} Ar`;
  }
  if (donnees.produit) return `${donnees.produit} · ${donnees.disponible} unités`;
  if (donnees.facture) {
    return `${donnees.facture} · ${new Intl.NumberFormat("fr-FR").format(Number(donnees.montant || 0))} Ar`;
  }
  if (donnees.message) return donnees.message;
  if (donnees.code) return `${donnees.code} · ${donnees.service || ""}`.trim();
  if (donnees.nom_fichier) return donnees.nom_fichier;
  const cles = Object.keys(donnees);
  return cles.length ? cles.slice(0, 3).map((cle) => `${cle} : ${String(donnees[cle]).slice(0, 24)}`).join(" · ") : "—";
}

export function iconeAction(type) {
  return { notifier: "bell", prioriser: "flag", consigner: "shield" }[type] || "zap";
}
