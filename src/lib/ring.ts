import type { RingConfigDoc } from "./oura/types";

const MODEL: Record<string, string> = { gen1: "Oura Ring (1st generation)", gen2: "Oura Ring Gen2", gen2m: "Oura Ring Gen2", gen3: "Oura Ring Gen3", gen4: "Oura Ring 4", or4: "Oura Ring 4", or5: "Oura Ring 5" };
const words = (s?: string | null) => (s ? s.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()) : "");

/** Hardware codes from the API as something a person would say. Unknown codes are shown as given. */
export const ringModel = (r: RingConfigDoc) => MODEL[r.hardware_type ?? ""] ?? (words(r.hardware_type) || "Ring");
export const ringName = (r: RingConfigDoc) => [ringModel(r), words(r.color)].filter(Boolean).join(", ");
export const ringFinish = (r: RingConfigDoc) => [words(r.design), words(r.color)].filter(Boolean).join(", ");
