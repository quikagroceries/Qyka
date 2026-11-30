import type { ComponentProps } from "react";
import type { Pill } from "@/components/admin/kit";

type Tone = NonNullable<ComponentProps<typeof Pill>["tone"]>;

/** How each application status reads, and the colour it carries. Shared by the queue and the review page. */
export const APPLICATION_STATUS: Record<string, { label: string; tone: Tone }> = {
  pending: { label: "Awaiting review", tone: "warning" },
  changes_requested: { label: "Sent back", tone: "brand" },
  approved: { label: "Approved", tone: "success" },
  rejected: { label: "Rejected", tone: "danger" },
  withdrawn: { label: "Withdrawn", tone: "neutral" },
};

export const APPLICATION_KIND: Record<string, string> = { agent: "Agent", rider: "Rider", shopkeeper: "Shopkeeper" };

export const VEHICLE: Record<string, string> = { bicycle: "Bicycle", motorbike: "Motorbike", keke: "Tricycle (keke)", car: "Car" };

export const STALL_YEARS: Record<string, string> = { "<1": "Less than a year", "1-3": "1 to 3 years", "3-5": "3 to 5 years", "5+": "More than 5 years" };

const STALL_ANGLE: Record<string, string> = { front: "Front", inside: "Where orders would wait" };

const ANGLE: Record<string, string> = {
  front: "Front", back: "Back", left: "Left side", right: "Right side", frontLeft: "Front-left corner", backRight: "Back-right corner",
  plate: "Plate", tyre: "Tyre", dash: "Dashboard", "front-seats": "Front seats", "back-seat": "Back seat", boot: "Boot",
  box: "Delivery box", cabin: "Passenger area", driver: "Driver seat", carrier: "Carrier or bag",
};

export function documentTitle(label: string): string {
  if (label.startsWith("vehicle_photo:")) return "Vehicle · " + (ANGLE[label.split(":")[1]] || label.split(":")[1]);
  if (label.startsWith("stall_photo:")) return "Stall · " + (STALL_ANGLE[label.split(":")[1]] || label.split(":")[1]);
  const guarantor = label.match(/^guarantor_(\d)_address_proof$/);
  if (guarantor) return `Guarantor ${guarantor[1]} · proof of address`;
  return (
    { address_proof: "Proof of address", id_document: "ID document", selfie: "Selfie", licence_photo: "Driver's licence", papers_photo: "Vehicle papers" }[label] ||
    label
  );
}

export const shortDate = (iso?: string | null) =>
  iso ? new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) : "";

export const dateTime = (iso?: string | null) =>
  iso ? new Date(iso).toLocaleString(undefined, { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "";
