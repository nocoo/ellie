import { EMPTY_HOME_STATS } from "@ellie/types";
import type { PublicStats } from "../../handlers/stats";
import { readDailyStatistics } from "../daily-statistics";
import type { Env } from "../env";

export async function loadPublicStats(env: Env): Promise<PublicStats> {
	return (await readDailyStatistics(env))?.stats ?? { ...EMPTY_HOME_STATS };
}
