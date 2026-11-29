# Moteur de règles métier événementiel

Service monolithique qui reçoit des événements métier, évalue des règles configurables,
exécute des actions et conserve une trace complète de chaque décision.

Projet pédagogique — Programmation événementielle — Master 1 — École Numérique — 2026.

## Fonctionnalités

- bus d'événements asynchrone avec file d'attente ;
- six règles métier activables, modifiables et supprimables ;
- conditions et actions configurables sans redémarrage ;
- délai d'exécution visible par règle ;
- fenêtres colorées dans l'interface ;
- journal structuré : règle, décision, trace, durée, actions ;
- cycle de vie strict des commandes ;
- liaison entre une commande et ses événements ;
- création d'événements par formulaire ou fichier JSON ;
- surveillance d'un dossier de dépôt ;
- suppression par sélection dans le journal et les événements ;
- tests automatisés.

## Langages et technologies

| Élément | Version / rôle |
|---|---|
| Python | 3.11 ou supérieur — service, moteur, tests |
| FastAPI | API HTTP et flux temps réel |
| Uvicorn | serveur ASGI |
| SQLite | base de données locale |
| `asyncio` | file d'attente et traitements asynchrones |
| watchdog | surveillance du dossier `dropbox/` |
| pytest | tests automatisés |
| JavaScript / JSX | interface React |
| React | interface web |
| Vite | compilation de l'interface |
| HTML / CSS | structure et style de l'interface |
| SQL | schéma et requêtes SQLite |
| Bash | commandes d'installation et de lancement |

## Architecture

Le projet est **monolithique** : un seul processus FastAPI sert l'API REST, le flux temps
réel, les traitements asynchrones et l'interface compilée.

```text
Interface React
      │
      ▼
API FastAPI ──► base SQLite (events, rules, orders, executions)
      │
      ▼
Bus d'événements + file d'attente
      │
      ▼
Deux traitements asynchrones
      │
      ▼
Moteur de règles
      ├── condition vraie  ──► délai ──► actions ──► journal
      └── condition fausse ──► journal
      │
      ▼
Flux temps réel ──► interface et fenêtres colorées
```

Modules principaux :

- `app/main.py` : démarrage du monolithe ;
- `app/api.py` : routes, validation et ingestion des événements ;
- `app/bus.py` : bus, abonnements et file ;
- `app/engine.py` : sélection et évaluation des règles ;
- `app/conditions.py` : opérateurs de condition ;
- `app/actions.py` : notifications, priorisation, consignation ;
- `app/watcher.py` : surveillance du dossier ;
- `web/` : interface React.

## Étapes de conception

1. **Modélisation du domaine** : clients, commandes, événements, règles, exécutions et
   notifications.
2. **Définition du cycle de vie** : états d'une commande et transitions autorisées.
3. **Séparation des responsabilités** : produire un fait, décider, agir, journaliser.
4. **Bus et file** : découplage entre l'interface et le moteur, traitement asynchrone.
5. **Moteur de règles** : conditions interprétées comme des données, actions
   interchangeables, délai par règle.
6. **Journalisation** : une ligne par règle examinée, écrite avant les actions.
7. **Interface et API** : routes REST, flux temps réel, formulaires et tableaux.
8. **Tests** : conditions, moteur, délai, API, commandes, journal et surveillance.

## Prérequis

- Python 3.11 ou supérieur ;
- pip ;
- Node.js 20 ou supérieur uniquement pour reconstruire l'interface.

Le build de l'interface est déjà fourni : Node.js n'est pas nécessaire pour lancer le
service.

## Installation

```bash
cd "Groupe 10-M1 EN Moteur de règles métier événementiel-code"
python3 -m venv .venv
source .venv/bin/activate
python -m pip install --upgrade pip
pip install -r requirements.txt
```

Sous Windows, l'activation de l'environnement se fait avec :

```bat
.venv\Scripts\activate
```

## Lancement

```bash
python -m app
```

Ouvrir ensuite :

```text
http://127.0.0.1:8000
```

Au premier lancement, la base `data/engine.db` est créée avec 12 clients, 12 commandes et
6 règles. Le journal est vide au départ.

Pour arrêter le service : `Ctrl+C`.

## Installation (via Git)

Si vous souhaitez cloner le projet depuis GitHub :

```bash
# Cloner le dépôt
git clone https://github.com/Andry426/Motor-engine.git
cd Motor-engine

# Créer et activer l'environnement virtuel
python3 -m venv .venv
source .venv/bin/activate  # Windows : .venv\Scripts\activate

# Installer les dépendances
pip install -r requirements.txt

# Lancer le service
python -m app

## Données de démonstration

Charger l'historique complet :

```bash
python -m app.seed
```

Charger uniquement les clients, commandes et règles :

```bash
python -m app.cli seed --sans-journal
```

Réinitialiser la base avec l'historique :

```bash
python -m app.cli seed --force
```

## Règles fournies

| Règle | Nom | Condition | Délai |
|---|---|---|---|
| R-01 | Commande importante | montant > 1 000 000 Ar | 0,9 s |
| R-02 | Client prioritaire | segment = prioritaire | 0,7 s |
| R-03 | Commande annulée | statut = annulée | 0,8 s |
| R-04 | Stock faible | disponible < seuil | 0,6 s |
| R-05 | Paiement reçu | facture présente | 0,5 s |
| R-06 | Alerte critique | gravité = critique | 1,2 s |

## Commandes et transitions

| État actuel | Actions autorisées |
|---|---|
| créée | confirmer, annuler |
| confirmée | expédier, annuler |
| expédiée | marquer livrée |
| livrée | aucune — état final |
| annulée | aucune — état final |

Une transition interdite renvoie une erreur 409 et ne modifie rien. Les événements
`commande.creee` et `commande.statut.change` sont liés à une commande par `events.order_id`.
Les événements de stock, d'alerte et de fichier restent indépendants.

## Structure du projet

```text
app/                  service, bus, moteur, actions, API, surveillance
sql/schema.sql        schéma de la base SQLite
data/engine.db        base prête à l'emploi
web/                  interface React et build compilé
tests/                29 tests automatisés
captures/             captures d'écran
dropbox/              dossier surveillé
scripts/              script de performance
requirements.txt      dépendances Python
```

## Interface de programmation

| Méthode | Route | Rôle |
|---|---|---|
| GET | `/api/health` | état du service |
| GET | `/api/stats` | indicateurs et série de sept jours |
| GET | `/api/events` | liste filtrée des événements |
| POST | `/api/events` | créer un événement |
| POST | `/api/events/delete` | supprimer des événements |
| GET | `/api/events/{id}` | détail et décisions |
| GET | `/api/rules` | liste des règles |
| POST | `/api/rules` | ajouter une règle |
| PUT | `/api/rules/{id}` | modifier une règle |
| DELETE | `/api/rules/{id}` | supprimer une règle |
| PATCH | `/api/rules/{id}/toggle` | activer ou désactiver |
| GET | `/api/journal` | journal filtrable |
| POST | `/api/journal/delete` | supprimer des lignes |
| GET | `/api/journal.csv` | export CSV |
| GET | `/api/orders` | commandes |
| PATCH | `/api/orders/{id}/status` | transition autorisée |
| GET | `/api/scenarios` | scénarios |
| PUT | `/api/scenarios/{id}` | modifier un scénario |
| POST | `/api/demo/scenario` | lancer un scénario |
| GET/POST | `/api/watchdog` | état et activation de la surveillance |

Documentation interactive de l'API : `http://127.0.0.1:8000/api/docs`.

## Reconstruire l'interface

```bash
cd web
npm install
npm run build
```

Le résultat est écrit dans `web/dist` et servi directement par FastAPI.

## Tests

```bash
pytest -q
```

Résultat attendu : **29 tests réussis**.

Les tests couvrent les opérateurs, les conditions composées, le moteur, les délais, les
données invalides, les routes, le journal, les règles, les commandes, les scénarios et la
surveillance de dossier.

## Dépannage

- **Interface non compilée** : exécuter `npm run build` dans `web/`.
- **Port occupé** : `ERE_PORT=8080 python -m app`.
- **Base verrouillée** : arrêter le service puis `python -m app.cli seed --force`.
- **Aucune fenêtre colorée** : vérifier le flux temps réel et l'état de la règle.
- **Commande introuvable** : renseigner une référence existante ou laisser
  `commande.creee` créer la commande.

## Auteurs

RAJAONIMANANA Johanna · RANABOSON Mulat Mandaniaina Hanania · RAMANANTOANINA Andry Christian

Groupe 10 — M1 EN — 2026.
