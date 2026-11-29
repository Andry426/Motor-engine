import React, { useMemo } from "react";
import Icon from "../components/Icon";
import { Card, EmptyState, Loading, PageHeader } from "../components/ui";
import { useApi } from "../lib/hooks";
import { useI18n } from "../lib/i18n";
import { useLive } from "../lib/live";
import { fmtDay, fmtNumber, fmtPercent, timeAgo } from "../lib/format";
import { metaEvenement, resumeDonnees } from "../lib/events";

export default function Dashboard({ navigate }) {
  const { t, lang } = useI18n();
  const { tick } = useLive();
  const { data, loading, error, refresh } = useApi("/api/stats", [tick]);

  const serie = data?.series || [];
  const maximum = useMemo(
    () => Math.max(1, ...serie.flatMap((jour) => [jour.events, jour.triggers])),
    [serie],
  );
  const maxRegle = Math.max(1, ...(data?.top_rules || []).map((regle) => regle.count));
  const totalSemaine = serie.reduce((somme, jour) => somme + jour.events, 0);
  const totalDeclenches = serie.reduce((somme, jour) => somme + jour.triggers, 0);

  return (
    <>
      <PageHeader
        title={t("dashboard.title")}
        subtitle={t("dashboard.subtitle")}
        actions={
          <>
            <button type="button" className="btn btn-ghost" onClick={() => refresh()}>
              <Icon name="refresh" size={15} />
              {t("common.refresh")}
            </button>
            <button type="button" className="btn btn-ghost" onClick={() => navigate("demonstration")}>
              <Icon name="beaker" size={15} />
              {t("nav.demo")}
            </button>
            <button type="button" className="btn btn-primary" onClick={() => navigate("evenements")}>
              <Icon name="plus" size={15} />
              {t("events.inject")}
            </button>
          </>
        }
      />

      {error && <div className="form-error" style={{ marginBottom: 16 }}>{error.message}</div>}

      {loading && !data ? (
        <Loading />
      ) : (
        <>
          <div className="grid grid-4">
            <Indicateur
              icone="activity"
              libelle={t("dashboard.events24")}
              valeur={fmtNumber(data?.events_24h ?? 0, lang)}
              pied={t("dashboard.eventsTotal", { total: fmtNumber(data?.events_total ?? 0, lang) })}
              accent
            />
            <Indicateur
              icone="sliders"
              libelle={t("dashboard.activeRules")}
              valeur={fmtNumber(data?.rules_enabled ?? 0, lang)}
              pied={t("dashboard.activeRulesFoot", { total: fmtNumber(data?.rules_total ?? 0, lang) })}
            />
            <Indicateur
              icone="bolt"
              libelle={t("dashboard.triggers")}
              valeur={fmtNumber(data?.triggered ?? 0, lang)}
              pied={t("dashboard.triggersFoot", { rate: fmtNumber(data?.trigger_rate ?? 0, lang) })}
              succes
            />
            <Indicateur
              icone="clock"
              libelle={t("dashboard.averageDelay")}
              valeur={`${fmtNumber(data?.avg_duration_ms ?? 0, lang, { maximumFractionDigits: 2 })}`}
              unite="ms"
              pied={t("dashboard.averageDelayFoot", { max: data?.max_duration_ms ?? 0 })}
            />
          </div>

          <div className="dash-main">
            <Card
              title={t("dashboard.chartTitle")}
              subtitle={t("dashboard.chartSubtitle")}
              actions={
                <div className="chart-legend">
                  <span className="legend-item"><span className="legend-swatch soft" />{t("dashboard.received")}</span>
                  <span className="legend-item"><span className="legend-swatch" />{t("dashboard.triggered")}</span>
                </div>
              }
            >
              <div className="chart">
                <div className="row-between">
                  <div className="chart-total"><strong>{fmtNumber(totalSemaine, lang)}</strong> {t("dashboard.received").toLowerCase()}</div>
                  <div className="chart-total"><strong>{fmtNumber(totalDeclenches, lang)}</strong> {t("dashboard.triggered").toLowerCase()}</div>
                </div>
                <div className="chart-plot">
                  {serie.map((jour) => (
                    <div className="chart-day" key={jour.date}>
                      <div className="chart-bars">
                        <span
                          className="chart-bar events"
                          style={{ height: `${Math.max(2, (jour.events / maximum) * 100)}%` }}
                          title={`${jour.date} · ${jour.events}`}
                        />
                        <span
                          className="chart-bar triggers"
                          style={{ height: `${Math.max(2, (jour.triggers / maximum) * 100)}%` }}
                          title={`${jour.date} · ${jour.triggers}`}
                        />
                      </div>
                      <span className="chart-label">{fmtDay(jour.date, lang)}</span>
                    </div>
                  ))}
                </div>
              </div>
            </Card>

            <Card title={t("dashboard.topRules")} subtitle={t("dashboard.topRulesSubtitle")}>
              {!data?.top_rules?.length ? (
                <EmptyState icon="sliders" title={t("dashboard.noTrigger")} />
              ) : (
                <div className="bars">
                  {data.top_rules.map((regle) => (
                    <div className="bar-row" key={regle.code}>
                      <span className="bar-label">
                        <span className="rule-dot" style={{ background: regle.color }} />
                        <span>{regle.name}</span>
                      </span>
                      <span className="bar-value">{regle.count}</span>
                      <span className="bar-track">
                        <span
                          className="bar-fill"
                          style={{ width: `${(regle.count / maxRegle) * 100}%`, background: regle.color }}
                        />
                      </span>
                    </div>
                  ))}
                </div>
              )}
              <div className="regle-legende">
                <span>6 règles</span>
                <span>R-01 à R-06</span>
              </div>
            </Card>
          </div>

          <Card
            title={t("dashboard.recentEvents")}
            actions={
              <button type="button" className="btn btn-quiet btn-sm" onClick={() => navigate("evenements")}>
                {t("dashboard.seeAll")}
                <Icon name="arrowRight" size={13} />
              </button>
            }
            className="section-gap"
            flush
          >
            {!data?.recent_events?.length ? (
              <EmptyState icon="bolt" title={t("dashboard.noData")} />
            ) : (
              <table className="data">
                <tbody>
                  {data.recent_events.map((evenement) => {
                    const meta = metaEvenement(evenement.type);
                    return (
                      <tr className="row-click" key={evenement.id} onClick={() => navigate("evenements")}>
                        <td style={{ width: 40 }}>
                          <span className={`type-icon ${meta.ton}`}>
                            <Icon name={meta.icone} size={14} />
                          </span>
                        </td>
                        <td>
                          <div className="type-name">{meta.libelle}</div>
                          <div className="type-sub">{resumeDonnees(evenement.payload)}</div>
                        </td>
                        <td className="nowrap" style={{ width: 110 }}>
                          <span className="text-xs muted">{timeAgo(evenement.received_at, lang, t)}</span>
                        </td>
                        <td style={{ width: 100 }}>
                          {evenement.triggered > 0 ? (
                            <span className="chip chip-accent">{evenement.triggered} déclenchée(s)</span>
                          ) : (
                            <span className="muted text-xs">—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </Card>
        </>
      )}
    </>
  );
}

function Indicateur({ icone, libelle, valeur, unite, pied, accent = false, succes = false }) {
  return (
    <div className={`card kpi ${accent ? "accent" : ""} ${succes ? "success" : ""}`}>
      <div className="kpi-label">{libelle}</div>
      <span className="kpi-icon"><Icon name={icone} size={16} /></span>
      <div className="kpi-value">
        {valeur}
        {unite && <small>{unite}</small>}
      </div>
      <div className="kpi-foot">{pied}</div>
    </div>
  );
}
