# Comprendre le projet

## Moteur de règles métier événementiel — guide pédagogique

Ce guide explique **comment** le projet fonctionne, **où** se trouvent les mécanismes
demandés par le cours et **pourquoi** ils ont été construits ainsi. Il complète le rapport
et le README, sans reprendre toute l'installation.

L'objectif pédagogique est la mise en œuvre d'une structure événementielle complète :

- un **bus d'événements** qui transporte des faits métier ;
- un **traitement asynchrone** qui ne bloque pas l'interface ;
- une **journalisation structurée** qui garde la trace de chaque décision.

Les six règles, les délais et les fenêtres colorées sont la partie visible. Le cœur du
travail se trouve dans trois fichiers : `app/bus.py`, `app/engine.py` et
`app/conditions.py`.

![Figure 1 — Le flux d'un événement](images/flux.png)

*Figure 1 — L'interface publie un événement ; le bus le met en file ; un traitement
l'exécute ; le moteur décide ; la base garde la trace.*

## 0. Comprendre sans jargon

Cette section peut être lue seule. Elle raconte le projet avec une situation de la vie
quotidienne, avant de nommer les objets techniques.

### 0.1 Le restaurant « Chez Julie »

Imaginez un restaurant. Il s'y passe des choses :

- un client commande ;
- un client annule ;
- il reste peu de vanille en cuisine ;
- un client paie ;
- une alerte critique arrive.

Ces choses qui viennent de se passer sont des **événements**.

Le gérant a affiché des consignes dans la cuisine :

- « SI la commande dépasse 1 000 000 Ar ALORS prévenir le responsable » ;
- « SI le client est prioritaire ALORS prévenir le commercial » ;
- « SI le stock est bas ALORS prévenir la logistique ».

Ces consignes sont des **règles**.

Le serveur qui lit les faits, regarde les consignes et applique celles qui correspondent
est le **service**.

Le cahier où il note « commande 12 : règle 1 appliquée, règle 2 ignorée » est le
**journal**.

L'écran au comptoir qui affiche les alertes est l'**interface web**.

| Dans la vie quotidienne | Dans le projet |
|---|---|
| « Le client a commandé pour 1 250 000 Ar » | Un **événement** |
| « Si la commande dépasse 1 000 000 Ar, prévenir le responsable » | Une **règle** |
| Le serveur qui applique les consignes | Le **service** |
| Le cahier des décisions | Le **journal** |
| Le voyant rouge qui s'allume | La **fenêtre colorée** |
| La boîte aux lettres où un livreur dépose une fiche | La **surveillance de dossier** |
| L'écran du comptoir | L'**interface web** |

### 0.2 Qu'est-ce qu'un événement ?

Un événement, c'est **une chose qui vient de se passer**.

Dans le projet :

- une commande vient d'être créée ;
- une commande vient d'être annulée ;
- le stock vient de passer sous le seuil ;
- un paiement vient d'être reçu ;
- une alerte critique vient d'arriver.

Un événement ne dit pas quoi faire. Il dit seulement :

> « Voilà ce qui s'est passé. »

Exemple :

> **Événement :** commande de 1 250 000 Ar pour un client prioritaire.

### 0.3 Qu'est-ce qu'une règle ?

Une règle, c'est **une consigne de la forme SI… ALORS…**

> **SI** le montant de la commande est supérieur à 1 000 000 Ar  
> **ALORS** envoyer un message au responsable et afficher une fenêtre rouge.

Une règle ne crée pas l'événement. Elle **réagit** à l'événement.

- l'événement, c'est le client qui commande ;
- la règle, c'est la consigne du gérant ;
- l'action, c'est le serveur qui prévient le responsable.

### 0.4 Qui déclenche un événement ?

Ce n'est **pas la règle**. La règle ne déclenche pas l'événement.

L'événement peut venir de trois endroits :

1. **une personne, manuellement** : vous cliquez sur « Lancer » dans un scénario, vous
   changez le statut d'une commande, ou vous injectez un événement ;
2. **le dossier surveillé, automatiquement** : un fichier est déposé et le service le
   transforme en événement ;
3. **un autre logiciel, dans la vraie vie** : un site de vente, une caisse ou un logiciel
   de stock envoie l'événement au service.

Dans la démonstration, c'est souvent vous qui jouez tous les rôles. C'est pour cela que
cela peut paraître étrange : dans une vraie entreprise, le commercial confirme, l'entrepôt
expédie et le transporteur livre.

### 0.5 Est-ce automatique ou manuel ?

Il faut séparer deux choses.

**La création de l'événement** peut être :

- **manuelle** : vous cliquez sur un scénario ;
- **automatique** : un fichier est déposé dans le dossier surveillé.

**Le traitement de l'événement** est **automatique** dès qu'il entre :

1. le service le reçoit ;
2. il regarde les règles actives ;
3. il applique celles qui correspondent ;
4. il écrit dans le journal ;
5. il affiche les fenêtres.

Vous n'avez pas à cliquer sur « appliquer les règles ». C'est le service qui le fait.

**L'activation des règles** est manuelle : une règle désactivée est ignorée ; une règle
active s'applique automatiquement aux événements suivants.

### 0.6 Qu'est-ce que le service ?

Le service, c'est **le programme qui travaille en arrière-plan**.

- l'interface web, c'est **l'écran du comptoir** ;
- le service, c'est **le serveur dans la cuisine** ;
- la base de données, c'est **le cahier** ;
- les règles, ce sont **les consignes affichées**.

L'écran ne décide rien. Il affiche et il envoie les demandes.

Le service, lui, décide :

> « Cette commande dépasse le seuil. J'applique la règle R-01. J'attends 0,9 seconde.
> J'envoie la notification. J'écris dans le journal. »

C'est un seul programme, sur une seule adresse : `http://127.0.0.1:8000`.

### 0.7 Commande ou événement ?

C'est la distinction la plus importante du projet.

> **Une commande est un objet métier. Un événement est un fait qui arrive à cet objet.**

La commande existe dans la table `orders`. L'événement est écrit dans la table `events`.

Prenez un **colis** :

- le colis, c'est la **commande** ;
- les scans du transporteur sont les **événements** :
  - colis pris en charge ;
  - arrivé au centre de tri ;
  - en cours de livraison ;
  - livré.

Vous avez **un seul colis**, mais **plusieurs scans**.

| Question | Commande | Événement |
|---|---|---|
| C'est quoi ? | un dossier d'achat | un fait daté |
| Combien par commande ? | une seule commande | plusieurs événements |
| Où le voir ? | menu **Commandes** | menu **Événements** |

La commande `CMD-2026-112` peut avoir quatre événements : créée, confirmée, expédiée,
livrée. C'est normal.

### 0.8 Pourquoi deux lignes de journal pour un seul événement ?

Parce que **le journal ne compte pas les événements : il compte les règles examinées**.

Prenons cet événement :

> **Événement :** commande créée de **1 250 000 Ar** pour un client **prioritaire**.

Le moteur examine les règles qui concernent une création de commande :

- R-01 : « commande supérieure à 1 000 000 Ar » → **vraie** ;
- R-02 : « client prioritaire » → **vraie**.

| Événement | Règle | Décision |
|---|---|---|
| Commande créée | R-01 | déclenchée |
| Commande créée | R-02 | déclenchée |

Il y a **deux lignes**, mais **un seul événement**. Ce n'est pas un doublon : ce sont
**deux règles différentes** appliquées au même fait.

Autre cas : une commande de 120 000 Ar pour un client standard.

| Événement | Règle | Décision |
|---|---|---|
| Commande créée | R-01 | ignorée |
| Commande créée | R-02 | ignorée |

Deux lignes encore, mais aucune règle déclenchée. Ces lignes sont utiles : elles expliquent
pourquoi le responsable n'a pas été prévenu.

Pour un événement `commande.statut.change` vers `annulee`, le moteur n'examine que R-03.
Il n'y a donc qu'une seule ligne.

### 0.9 Pourquoi la surveillance de dossier ?

Imaginez une **boîte aux lettres**. Un livreur dépose une fiche standardisée. Le service
surveille la boîte et traite chaque fiche comme un événement.

L'avantage : un logiciel externe qui ne sait pas appeler notre API peut simplement
**déposer un fichier JSON**. Cela évite de construire une connexion compliquée.

Dans la démonstration, c'est vous qui déposez le fichier : vous êtes à la fois le livreur
et le restaurant. Dans la vraie vie, ce serait un autre logiciel. Cette partie est
**optionnelle** pour comprendre les six règles.

### 0.10 Le menu, à quoi ça sert ?

Le menu ne traite rien. Il change d'écran, comme les pièces d'une maison.

| Menu | Ce qu'il fait | Crée un événement ? |
|---|---|---|
| **Pilotage — Tableau de bord** | affiche les compteurs | non |
| **Pilotage — Événements** | affiche les faits ; permet d'en injecter un | oui, via l'injection |
| **Pilotage — Journal** | affiche les règles examinées | non |
| **Configuration — Règles** | modifie les règles | non |
| **Configuration — Commandes** | change un statut autorisé | oui |
| **Configuration — Démonstration** | lance un scénario, modifie un scénario | oui, via le scénario |

Les écrans de **Pilotage** observent. Les écrans de **Configuration** préparent ou testent.

### 0.11 Un cas complet, de bout en bout

Scénario : **Client prioritaire**.

1. Vous cliquez sur **Lancer**.
2. Le service crée un événement `commande.creee` avec un montant de 1 250 000 Ar.
3. L'événement est enregistré `en_attente`.
4. Le bus le met en file et prévient l'interface : une fenêtre « traitement en cours »
   apparaît.
5. Un traitement prend l'événement ; il passe `en_cours`.
6. Le moteur sélectionne R-01 et R-02.
7. R-01 est vraie : il attend 0,9 s, notifie le responsable et passe la commande en
   priorité haute.
8. R-02 est vraie : il attend 0,7 s et notifie le commercial.
9. Les deux lignes de journal sont écrites avec leur trace.
10. L'événement passe `traite`.
11. L'interface affiche la fenêtre rouge de R-01 et la fenêtre violette de R-02.
12. Vous ouvrez le **Journal** : deux lignes pour le même identifiant d'événement.

C'est le fonctionnement normal.

### 0.12 À retenir

> **Un événement est un fait. Une règle est une réaction. Le journal est la preuve.
> L'interface n'est que l'affichage.**

- une commande peut avoir plusieurs événements ;
- un événement peut produire plusieurs lignes de journal ;
- une ligne de journal correspond à **une règle examinée**, pas à un événement.

## 1. Le problème que le projet résout

Une application métier produit des faits : une commande est créée, un statut change, un
stock descend, un paiement arrive. Si chaque conséquence est écrite en dur dans
l'application, il faut modifier le code à chaque nouvelle règle.

Le projet sépare trois responsabilités :

1. **produire** un fait métier, sans savoir ce qu'on en fera ;
2. **décider** quelles règles s'appliquent et exécuter leurs actions ;
3. **conserver** une trace compréhensible de la décision.

Cette séparation est le sens du mot « événementiel » : on réagit à ce qui s'est passé, au
lieu d'appeler directement une fonction.

## 2. Les technologies et leur rôle

| Technologie | Rôle dans le projet | Ce qu'il faut retenir |
|---|---|---|
| Python | langage du service et du moteur | lire un fichier, manipuler un dictionnaire, appeler une fonction |
| FastAPI | reçoit les requêtes et expose les routes | une route reçoit des données et renvoie un résultat |
| SQLite | stocke événements, règles, journal | une base dans un fichier, interrogeable en SQL |
| `asyncio` | organise le traitement en arrière-plan | une file et des tâches qui attendent leur tour |
| `watchdog` | surveille un dossier | un fichier déposé devient un événement |
| React | affiche et commande | l'écran ne décide rien : il montre l'état du service |
| Vite | compile l'interface | produit les fichiers servis par FastAPI |

Le point essentiel n'est pas de connaître chaque bibliothèque en détail. Il est de
comprendre **le chemin d'une donnée** : elle entre par une route, traverse une file, est
évaluée, puis laisse une trace.

## 3. Le bus d'événements

### 3.1 Où ?

Le bus est dans `app/bus.py`, classe `EventBus`. Il est créé une seule fois dans
`app/main.py` :

```python
bus = EventBus()
```

Au démarrage, `main.py` abonne des observateurs aux sujets du bus, puis lance les
traitements :

```python
for topic in ("event.received", "event.processed", "event.failed", ...):
    bus.subscribe(topic, ws_manager.forward)

await bus.start(engine, config.WORKERS)
```

### 3.2 Comment ?

Le bus repose sur le **patron de l'observateur** : des fonctions s'abonnent à un sujet,
le bus les prévient quand un message arrive.

```python
def subscribe(self, topic, handler):
    self._subscribers[topic].append(handler)

async def emit(self, topic, data):
    for handler in list(self._subscribers.get(topic, [])):
        await handler(topic, data)
```

Il possède aussi une **file d'attente** :

```python
async def publish_event(self, event):
    await self.emit("event.received", event)
    self._queue.put_nowait(event["id"])
```

La file est bornée à 1 000 éléments. Si elle est pleine, l'événement est refusé et un
message `event.rejected` est émis. Ce choix évite de consommer toute la mémoire en cas de
pic.

### 3.3 Pourquoi ?

Parce que le producteur ne doit pas connaître les règles. La page qui change le statut
d'une commande appelle simplement `PATCH /api/orders/{id}/status`. Elle ne sait pas que
R-03 va prévenir le responsable. Ajouter une règle ne demande aucune modification de la
page.

Le bus permet aussi de brancher plusieurs observateurs sans les mélanger : l'interface
écoute pour afficher les fenêtres, le moteur écoute pour décider, le journal écoute pour
garder une trace.

## 4. Le traitement asynchrone

### 4.1 Le chemin complet

1. Une route appelle `ingest_event()` dans `app/api.py`.
2. L'événement est enregistré avec le statut `en_attente`.
3. `bus.publish_event()` émet `event.received` puis met l'identifiant dans la file.
4. Un des deux traitements (`_worker`) prend l'identifiant.
5. Il appelle le moteur dans un fil séparé :
   `await asyncio.to_thread(self._engine.process_event, event_id)`.
6. Le résultat est émis sur `event.processed`.
7. L'interface reçoit ce message par le flux temps réel et affiche les fenêtres.

### 4.2 Où ?

- la file : `EventBus._queue` dans `app/bus.py` ;
- les traitements : `EventBus._worker`, lancés par `EventBus.start(..., workers=2)` ;
- l'appel au moteur : `asyncio.to_thread` dans `_worker` ;
- l'exécution du délai : `RuleEngine.process_event` dans `app/engine.py` ;
- la notification de l'interface : `ws_manager.forward`, branché sur le bus.

```python
async def _worker(self, index):
    while not self._stopping:
        event_id = await self._queue.get()
        try:
            result = await asyncio.to_thread(self._engine.process_event, event_id)
            await self.emit("event.processed", result)
        finally:
            self._queue.task_done()
```

### 4.3 Pourquoi un fil séparé ?

SQLite est une bibliothèque **bloquante** : pendant une écriture, le programme attend. Si
cette attente se produisait directement dans la boucle `asyncio`, toutes les requêtes de
l'interface seraient ralenties.

`asyncio.to_thread` déplace l'appel bloquant dans un fil. La boucle reste libre pour
répondre aux requêtes et diffuser les messages. C'est le point le plus important du
traitement asynchrone du projet.

### 4.4 Pourquoi deux traitements ?

Deux événements peuvent être traités en parallèle. Le nombre est fixé par `ERE_WORKERS`,
par défaut 2. La base utilise le mode WAL de SQLite, qui permet de lire pendant qu'un fil
écrit.

### 4.5 Le délai

Chaque règle possède une colonne `delay_ms`. Lorsqu'une règle est déclenchée, le moteur
attend ce délai avant d'exécuter les actions :

```python
if appliquer_delai and rule["delay_ms"]:
    time.sleep(rule["delay_ms"] / 1000)
```

Ce délai est **pédagogique** : il rend visible le fait que le traitement se passe en
arrière-plan. Sans délai, la fenêtre apparaîtrait presque instantanément et l'utilisateur
ne verrait pas la différence entre un appel direct et un traitement asynchrone.

Le délai n'est pas appliqué pendant le chargement du jeu de démonstration
(`appliquer_delai=False`) pour que l'initialisation reste rapide.

### 4.6 Que se passe-t-il en cas d'erreur ?

- données illisibles : l'événement passe à `echec` avec un message ;
- action en échec : la ligne de journal passe à `echec`, les autres actions continuent ;
- file pleine : l'événement est refusé et signalé ;
- traitement interrompu : le bus émet `event.failed`.

Le worker attrape les exceptions : une erreur ne doit pas arrêter la boucle.

## 5. La journalisation structurée

### 5.1 Où ?

Dans `app/engine.py`, méthode `process_event`. Une ligne est écrite dans la table
`executions` **pour chaque règle évaluée**, qu'elle se déclenche ou non.

### 5.2 Comment ?

```python
execution_id = conn.execute(
    """INSERT INTO executions(event_id, rule_id, rule_code, rule_name, rule_version,
                              matched, trace, status, created_at)
       VALUES (?,?,?,?,?,?,?,?,?)""",
    (event_id, rule["id"], rule["code"], rule["name"], rule["version"],
     1 if matched else 0, json.dumps(trace, ensure_ascii=False),
     "declenchee" if matched else "ignoree", stamp),
).lastrowid
```

La **trace** vient de `evaluate_condition()` dans `app/conditions.py`. Elle contient :

```json
{
  "op": "gt",
  "field": "montant",
  "actual": 1250000,
  "expected": 1000000,
  "result": true
}
```

Pour une condition composée, la trace contient les enfants, ce qui permet d'afficher un
arbre dans le journal.

Après l'exécution des actions, la même ligne est mise à jour avec :

- `action_results` : la liste des actions et leur résultat ;
- `action_count`, `success_count` ;
- `duration_ms` : la durée réelle, délai compris ;
- `status` : `declenchee`, `ignoree` ou `echec`.

### 5.3 Pourquoi écrire la ligne avant les actions ?

Parce qu'une action peut échouer. Si on écrivait le journal seulement après, une panne
d'action ferait disparaître la décision. En écrivant d'abord, on sait toujours **quelle
règle a été évaluée et pourquoi**, même si l'action n'a pas abouti.

C'est la différence entre « je n'ai pas de trace » et « je sais que la règle s'est
déclenchée, mais la notification a échoué ».

### 5.4 Pourquoi structurée ?

Une simple phrase dans un fichier texte ne permet pas de filtrer, compter ou afficher un
arbre. Une ligne avec des champs (événement, règle, décision, durée, trace) permet :

- de filtrer par règle ou par décision dans l'interface ;
- de compter les déclenchements pour le tableau de bord ;
- d'exporter un fichier CSV ;
- de comparer la durée d'évaluation d'une règle à l'autre ;
- de comprendre une décision passée même si la règle a changé depuis.

### 5.5 Comment lire le journal ?

- une ligne = une règle évaluée pour un événement ;
- `declenchee` = la condition était vraie ;
- `ignoree` = la condition était fausse ;
- `echec` = la condition était vraie mais une action a échoué ;
- la colonne durée indique le temps passé, délai inclus ;
- le détail déplié montre l'arbre d'évaluation et les actions.

## 6. Un exemple complet : R-01

Événement reçu :

```json
{
  "type": "commande.creee",
  "payload": {
    "reference": "CMD-2026-113",
    "montant": 1250000,
    "client": {"nom": "Hery Ramanana", "segment": "prioritaire"}
  }
}
```

Déroulement :

1. le service enregistre l'événement `en_attente` ;
2. le bus le met en file ;
3. un traitement appelle le moteur ;
4. R-01 évalue `montant > 1 000 000` → vrai ;
5. le moteur attend 900 ms ;
6. il écrit une ligne `declenchee` avec la trace ;
7. il exécute la notification au responsable puis la priorisation ;
8. il met à jour la ligne avec les résultats ;
9. l'interface reçoit le résultat et affiche une fenêtre rouge « Commande importante »
   avec le statut « Alerte envoyée » et le délai 0,9 s.

R-02 s'exécute aussi si le client est prioritaire : une seconde fenêtre, violette,
apparaît. C'est ce que montre le scénario « Client prioritaire ».

## 7. Les six règles

| Règle | Condition | Fenêtre | Délai |
|---|---|---|---|
| R-01 Commande importante | montant supérieur à 1 000 000 Ar | rouge, « Alerte envoyée » | 0,9 s |
| R-02 Client prioritaire | segment du client = prioritaire | violette, « Client signalé » | 0,7 s |
| R-03 Commande annulée | statut = annulée | orange, « Responsable prévenu » | 0,8 s |
| R-04 Stock faible | disponible sous le seuil | jaune, « Réapprovisionnement demandé » | 0,6 s |
| R-05 Paiement reçu | facture présente | verte, « Paiement enregistré » | 0,5 s |
| R-06 Alerte critique | gravité = critique | rouge foncé, « Astreinte prévenue » | 1,2 s |

Chaque règle est une ligne de la table `rules`. La condition est un petit arbre JSON,
interprété par des stratégies (`app/conditions.py`). Les actions sont également des
stratégies (`app/actions.py`).

## 8. Démontrer en cinq minutes

1. lancer `python -m app` et ouvrir `http://127.0.0.1:8000` ;
2. montrer le tableau de bord : 6 règles, journal vide au départ ;
3. ouvrir **Règles** : montrer les six cartes, les couleurs et les délais ;
4. ouvrir **Démonstration** et lancer « Client prioritaire » ;
5. observer la fenêtre d'attente, puis les deux fenêtres colorées R-01 et R-02 ;
6. ouvrir **Journal** : la trace de R-01 et R-02, les messages, les durées ;
7. désactiver R-02, relancer le scénario : une seule fenêtre apparaît ;
8. activer la surveillance de dossier et déposer un fichier JSON : un nouvel événement
   apparaît.

Pour charger l'historique de démonstration avant la présentation :
`python -m app.seed`. Pour repartir d'un journal vide :
`python -m app.cli seed --sans-journal`.

## 9. Erreurs fréquentes

- **Rien ne se passe** : vérifier que le flux temps réel est connecté et que la règle est
  active.
- **La fenêtre apparaît en retard** : c'est le délai de la règle, pas un problème.
- **Une action échoue** : la commande n'existe pas dans la base ; le journal indique
  `echec` mais la décision reste visible.
- **Le port est occupé** : utiliser `ERE_PORT=8080 python -m app`.
- **L'interface est vide** : reconstruire avec `npm run build` dans `web/`.

## 10. Glossaire

**Événement** : fait métier passé, décrit par un type et des données.

**Bus** : composant qui transporte les événements et prévient les observateurs.

**File d'attente** : liste ordonnée dans laquelle les traitements prennent le travail.

**Traitement asynchrone** : travail exécuté en arrière-plan, sans bloquer l'interface.

**Règle** : condition et actions associées à un type d'événement.

**Délai** : attente volontaire avant l'exécution des actions d'une règle.

**Journal** : table qui garde une ligne par règle évaluée, avec trace et résultat.

**Trace** : détail structuré de l'évaluation (champ, valeur observée, valeur attendue,
résultat).

**Fenêtre colorée** : message visuel affiché après le traitement, propre à chaque règle.
