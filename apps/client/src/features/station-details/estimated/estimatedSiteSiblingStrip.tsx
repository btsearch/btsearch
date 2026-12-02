import { useTranslation } from "react-i18next";

import { SiblingChip, SiblingStripNav } from "../components/siblingChip";
import {
  type EstimatedSiteEntry,
  type EstimatedSiteOperator,
  findMatchedStationId,
  findPrimarySite,
  getEstimatedSitesName,
  listEstimatedSiteOperators,
} from "@/features/map/crowd/sites/estimatedSites";
import { type MapLookups, getOperatorLook, toBrandLook } from "@/features/map/data/mapLookups";
import { getObservedSiteMapHash } from "@/features/map/mapLinks";

type EstimatedSiteSiblingStripProps = {
  placeEntries: readonly EstimatedSiteEntry[];
  operatorId: number | null;
  latitude: number;
  longitude: number;
  lookups: MapLookups | undefined;
  onSelect: (operator: EstimatedSiteOperator) => void;
};

export function EstimatedSiteSiblingStrip({ placeEntries, operatorId, latitude, longitude, lookups, onSelect }: EstimatedSiteSiblingStripProps) {
  const { t } = useTranslation("main");
  const operators = listEstimatedSiteOperators(placeEntries);

  if (operators.length < 2) return null;

  return (
    <SiblingStripNav>
      {operators.map((operator) => {
        const look = getOperatorLook(lookups, operator.operatorId);
        const sites = operator.entries.map((entry) => entry.site);
        const matchedStationId = findMatchedStationId(operator);
        return (
          <SiblingChip
            key={String(operator.operatorId)}
            brand={toBrandLook(look)}
            operatorName={look.operator?.name ?? t("unknownOperator")}
            number={getEstimatedSitesName(sites)}
            href={
              matchedStationId === null
                ? `/#${getObservedSiteMapHash(findPrimarySite(sites).id, { latitude, longitude })}`
                : `/stations/${matchedStationId}`
            }
            isCurrent={operator.operatorId === operatorId}
            onSelect={() => onSelect(operator)}
          />
        );
      })}
    </SiblingStripNav>
  );
}
