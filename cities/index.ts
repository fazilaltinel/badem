import type { CityConfig } from "./types";
import { istanbul } from "./istanbul";
import { ankara } from "./ankara";

export const cities: Record<string, CityConfig> = { istanbul, ankara };
