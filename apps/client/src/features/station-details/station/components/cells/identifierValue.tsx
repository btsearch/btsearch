import { type CellIdentifierField, type CellIdentifiers, formatPciMod3, getCellIdentifier } from "../../utils/cells";
import { ValuePopover } from "./valuePopover";
import { EmptyValue } from "@/components/ui/emptyValue";

type IdentifierValueProps = {
  cell: CellIdentifiers;
  field: CellIdentifierField;
};

export function IdentifierValue({ cell, field }: IdentifierValueProps) {
  const value = getCellIdentifier(cell, field);
  if (value === null) return <EmptyValue />;
  return field === "pci" ? <ValuePopover value={value} detail={formatPciMod3(value)} /> : value;
}
