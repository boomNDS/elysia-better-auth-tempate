import { cron } from "@elysiajs/cron";
import { Elysia } from "elysia";
import { appLogger } from "../lib/logger";
import { runCleanup } from "../services/cleanup";

async function cleanup() {
	try {
		const result = await runCleanup();
		appLogger.log(
			`cleanup done: refreshTokens=${result.refreshTokensDeleted}, sessions=${result.sessionsDeleted}, verifications=${result.verificationsDeleted}, rateLimits=${result.rateLimitsDeleted}`,
			"Cleanup",
		);
	} catch (err) {
		appLogger.error(`cleanup failed: ${err}`, "Cleanup");
	}
}

export const scheduleCleanup = () => {
	let pending: Promise<void> | undefined;
	const scheduler = new Elysia().use(
		cron({
			name: "cleanup",
			// Daily at midnight
			pattern: "0 0 0 * * *",
			protect: true,
			run: () => {
				pending = cleanup();
				return pending;
			},
		}),
	);
	return async () => {
		scheduler.store.cron.cleanup.stop();
		await pending;
	};
};
