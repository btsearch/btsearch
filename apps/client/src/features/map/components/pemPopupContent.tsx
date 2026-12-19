import type { PlannedMeasurementEntry } from "../data/plannedMeasurements";
import { PlannedMeasurementRows } from "./plannedMeasurementRows";
import { PopupCoordinatesFooter, PopupLocationHeader } from "./popupParts";
import { CloseButton } from "@/components/ui/close-button";

type PemPopupProps = {
  entries: readonly PlannedMeasurementEntry[];
  latitude: number;
  longitude: number;
  onClose: () => void;
  onOpenStation: (stationId: number) => void;
};

export function PemPopupContent({ entries, latitude, longitude, onClose, onOpenStation }: PemPopupProps) {
  const { city, address } = entries[0].location;

  return (
    <div className="w-72 text-sm">
      <PopupLocationHeader city={city} address={address} actions={<CloseButton size="xs" onClick={onClose} />} />
      <div className="max-h-72 overflow-y-auto custom-scrollbar">
        <PlannedMeasurementRows entries={entries} onOpenStation={onOpenStation} />
      </div>
      <PopupCoordinatesFooter latitude={latitude} longitude={longitude} />
    </div>
  );
}
