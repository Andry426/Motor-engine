export const MODELES = {
  "commande.creee": {
    commande_id: 13,
    reference: "CMD-2026-113",
    montant: 1850000,
    devise: "MGA",
    statut: "creee",
    nombre_articles: 4,
    canal: "en ligne",
    client: {
      id: 1,
      nom: "Rakoto Andriana",
      courriel: "rakoto.andriana@exemple.mg",
      segment: "prioritaire",
      ville: "Antananarivo",
    },
  },
  "commande.statut.change": {
    commande_id: 12,
    reference: "CMD-2026-112",
    montant: 210000,
    devise: "MGA",
    ancien_statut: "confirmee",
    statut: "annulee",
    nombre_articles: 3,
    canal: "en ligne",
    client: { id: 12, nom: "Vola Rabemananjara", segment: "standard", ville: "Toamasina" },
  },
  "stock.faible": {
    code_produit: "SKU-7788",
    produit: "Vanille Bourbon 250 g",
    disponible: 3,
    seuil_minimum: 12,
    entrepot: "Antananarivo",
  },
  "paiement.recu": {
    facture: "FAC-2026-455",
    reference: "CMD-2026-112",
    montant: 1250000,
    client: { nom: "Andry Raveloson" },
  },
  "alerte.critique": {
    code: "ALT-910",
    gravite: "critique",
    service: "Paiement",
    message: "Passerelle indisponible : douze échecs consécutifs.",
  },
  "fichier.depose": {
    nom_fichier: "export-crm-2026-11-26.csv",
    lignes: 248,
    source: "logiciel de gestion",
  },
};

export function modelePour(type) {
  return MODELES[type] || { message: "Événement personnalisé" };
}

export const TYPES_MODELE = Object.keys(MODELES);
