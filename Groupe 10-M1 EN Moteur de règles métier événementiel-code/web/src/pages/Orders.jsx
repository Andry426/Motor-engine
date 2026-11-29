import React, { useState } from "react";
import Icon from "../components/Icon";
import { Card, Chip, EmptyState, PageHeader, Skeleton, useToast } from "../components/ui";
import { useApi } from "../lib/hooks";
import { useI18n } from "../lib/i18n";
import { useLive } from "../lib/live";
import { api } from "../lib/api";
import { fmtAmount, fmtDateTime } from "../lib/format";

const LIBELLES = {
  creee: "statusCreated",
  confirmee: "statusConfirmed",
  expediee: "statusShipped",
  livree: "statusDelivered",
  annulee: "statusCancelled",
};

const SUIVANTS = {
  creee: ["confirmee", "annulee"],
  confirmee: ["expediee", "annulee"],
  expediee: ["livree"],
  livree: [],
  annulee: [],
};

const ACTIONS = {
  confirmee: "confirm",
  expediee: "ship",
  livree: "deliver",
  annulee: "cancel",
};

export default function Orders() {
  const { t, lang } = useI18n();
  const { tick } = useLive();
  const toast = useToast();
  const { data, loading, error, refresh } = useApi("/api/orders", [tick]);
  const [enCours, setEnCours] = useState(null);

  const changer = async (commande, statut) => {
    if (statut === commande.status) return;
    setEnCours(commande.id);
    try {
      await api(`/api/orders/${commande.id}/status`, { method: "PATCH", body: { status: statut } });
      toast(t("orders.changed"), "success", `${commande.reference} → ${t(`orders.${LIBELLES[statut]}`)}`);
      refresh();
    } catch (exception) {
      toast(exception.message, "danger");
    } finally {
      setEnCours(null);
    }
  };

  return (
    <>
      <PageHeader
        title={t("orders.title")}
        subtitle={t("orders.subtitle")}
        actions={
          <button type="button" className="btn btn-ghost" onClick={() => refresh()}>
            <Icon name="refresh" size={15} />
            {t("common.refresh")}
          </button>
        }
      />

      <Card flush>
        {error && <div className="form-error" style={{ margin: 20 }}>{error.message}</div>}
        {loading && !data ? (
          <Skeleton rows={7} />
        ) : !data?.items?.length ? (
          <EmptyState icon="bag" title={t("orders.empty")} />
        ) : (
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  <th>{t("orders.reference")}</th>
                  <th>{t("orders.customer")}</th>
                  <th className="num">{t("orders.amount")}</th>
                  <th>{t("orders.status")}</th>
                  <th>{t("orders.priority")}</th>
                  <th>{t("orders.channel")}</th>
                  <th className="num">{t("orders.items")}</th>
                  <th>{t("orders.created")}</th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((commande) => (
                  <tr key={commande.id}>
                    <td>
                      <div className="cell-strong mono" style={{ fontSize: 11.5 }}>{commande.reference}</div>
                      <div className="cell-sub">n° {commande.id}</div>
                    </td>
                    <td>
                      <div className="cell-strong">{commande.customer_name}</div>
                      <div className="cell-sub">
                        <Chip tone={commande.customer_segment === "prioritaire" ? "accent" : "neutral"} className="chip-mini">
                          {commande.customer_segment}
                        </Chip>
                      </div>
                    </td>
                    <td className="num">
                      <div className="cell-strong">{fmtAmount(commande.amount, lang)}</div>
                    </td>
                    <td>
                      {enCours === commande.id ? (
                        <span className="text-xs muted">{t("common.loading")}</span>
                      ) : (
                        <div className="row" style={{ gap: 5, flexWrap: "wrap" }}>
                          <Chip tone={commande.status === "annulee" ? "danger" : commande.status === "livree" ? "success" : "neutral"}>
                            {t(`orders.${LIBELLES[commande.status]}`)}
                          </Chip>
                          {(SUIVANTS[commande.status] || []).map((statut) => (
                            <button
                              type="button"
                              className={`btn btn-sm ${statut === "annulee" ? "btn-danger" : "btn-ghost"}`}
                              key={statut}
                              onClick={() => changer(commande, statut)}
                              title={`${t("orders.change")} → ${t(`orders.${LIBELLES[statut]}`)}`}
                            >
                              {t(`orders.${ACTIONS[statut]}`)}
                            </button>
                          ))}
                          {!(SUIVANTS[commande.status] || []).length && (
                            <span className="text-xs muted">État final</span>
                          )}
                        </div>
                      )}
                    </td>
                    <td>
                      <Chip tone={commande.priority === "critique" ? "danger" : commande.priority === "haute" ? "warn" : "neutral"}>
                        {commande.priority === "critique" ? t("orders.priorityCritical") : commande.priority === "haute" ? t("orders.priorityHigh") : t("orders.priorityNormal")}
                      </Chip>
                    </td>
                    <td><span className="chip chip-outline chip-mono">{commande.channel}</span></td>
                    <td className="num muted">{commande.items_count}</td>
                    <td className="nowrap muted">{fmtDateTime(commande.created_at, lang)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="pager">
          <span>{data?.items?.length ?? 0} commandes</span>
          <span className="mono text-xs">SQLite</span>
        </div>
      </Card>
    </>
  );
}
