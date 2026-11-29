import React, { useEffect, useMemo, useState } from "react";
import Icon from "./components/Icon";
import Popups from "./components/Popups";
import { useI18n } from "./lib/i18n";
import { useLive } from "./lib/live";
import Dashboard from "./pages/Dashboard";
import Events from "./pages/Events";
import Rules from "./pages/Rules";
import Journal from "./pages/Journal";
import Orders from "./pages/Orders";
import Demo from "./pages/Demo";

const NAVIGATION = [
  { id: "tableau-de-bord", icon: "grid", groupe: "nav.groupPilot" },
  { id: "evenements", icon: "bolt", groupe: "nav.groupPilot" },
  { id: "journal", icon: "list", groupe: "nav.groupPilot" },
  { id: "regles", icon: "sliders", groupe: "nav.groupConfig" },
  { id: "commandes", icon: "bag", groupe: "nav.groupConfig" },
  { id: "demonstration", icon: "beaker", groupe: "nav.groupConfig" },
];

const PAGES = {
  "tableau-de-bord": Dashboard,
  evenements: Events,
  regles: Rules,
  journal: Journal,
  commandes: Orders,
  demonstration: Demo,
};

const LIBELLES = {
  "tableau-de-bord": "nav.dashboard",
  evenements: "nav.events",
  regles: "nav.rules",
  journal: "nav.journal",
  commandes: "nav.orders",
  demonstration: "nav.demo",
};

function routeActuelle() {
  const brut = window.location.hash.replace(/^#\/?/, "").split("?")[0];
  return PAGES[brut] ? brut : "tableau-de-bord";
}

export default function App() {
  const { t } = useI18n();
  const { status } = useLive();
  const [route, setRoute] = useState(routeActuelle);

  useEffect(() => {
    const changer = () => {
      setRoute(routeActuelle());
      window.scrollTo({ top: 0 });
    };
    window.addEventListener("hashchange", changer);
    if (!window.location.hash) window.location.hash = "#/tableau-de-bord";
    return () => window.removeEventListener("hashchange", changer);
  }, []);

  useEffect(() => {
    document.title = `${t(LIBELLES[route])} · ${t("app.name")}`;
  }, [route, t]);

  const naviguer = (id) => {
    if (id === route) return;
    window.location.hash = `#/${id}`;
  };

  const Page = useMemo(() => PAGES[route] || Dashboard, [route]);
  const groupes = useMemo(() => {
    const carte = new Map();
    for (const item of NAVIGATION) {
      if (!carte.has(item.groupe)) carte.set(item.groupe, []);
      carte.get(item.groupe).push(item);
    }
    return [...carte.entries()];
  }, []);

  const etat = status === "live" ? "common.live" : status === "offline" ? "common.offline" : "common.connecting";

  return (
    <div className="app">
      <aside className="sidebar">
        <div className="brand">
          <span className="brand-tile">
            <Icon name="bolt" size={21} strokeWidth={1.9} />
          </span>
          <div className="brand-text">
            <span className="brand-name">{t("app.name")}</span>
            <span className="brand-sub">{t("app.subtitle")}</span>
          </div>
        </div>

        <nav className="nav">
          {groupes.map(([groupe, items]) => (
            <React.Fragment key={groupe}>
              <div className="nav-group">{t(groupe)}</div>
              {items.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={`nav-item ${route === item.id ? "is-active" : ""}`}
                  onClick={() => naviguer(item.id)}
                  aria-current={route === item.id ? "page" : undefined}
                >
                  <span className="nav-icon">
                    <Icon name={item.icon} size={17} />
                  </span>
                  <span className="nav-label">{t(LIBELLES[item.id])}</span>
                </button>
              ))}
            </React.Fragment>
          ))}
        </nav>

        <div className="sidebar-foot">
          <div className={`bus-state is-${status}`}>
            <span className="dot" />
            <div className="bus-text">
              <strong>{t(etat)}</strong>
              <span>flux temps réel</span>
            </div>
          </div>
          <div className="sidebar-version">
            <span>v2.0</span>
            <span>SQLite</span>
          </div>
        </div>
      </aside>

      <div className="main">
        <div className="topbar">
          <div className="crumbs">
            <span>{t("app.console")}</span>
            <Icon name="chevronRight" size={12} />
            <span className="current">{t(LIBELLES[route])}</span>
          </div>
          <div className="top-actions">
            <span className={`top-pill ${status}`}>
              <span className="dot" />
              {t(etat)}
            </span>
          </div>
        </div>

        <main className="page">
          <Page navigate={naviguer} />
        </main>
      </div>

      <Popups />

      <nav className="mobile-nav">
        {NAVIGATION.map((item) => (
          <button
            key={item.id}
            type="button"
            className={route === item.id ? "is-active" : ""}
            onClick={() => naviguer(item.id)}
          >
            <span className="nav-icon">
              <Icon name={item.icon} size={17} />
            </span>
            {t(LIBELLES[item.id])}
          </button>
        ))}
      </nav>
    </div>
  );
}
