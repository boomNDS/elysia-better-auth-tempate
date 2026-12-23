import { createApp } from "./app";
import { appConfig } from "./config";
import { scheduleCleanup } from "./jobs/cleanup";
import { appLogger } from "./lib/logger";
import { prisma } from "./lib/prisma";

const { port } = appConfig;

export const startServer = (p = port) => {
	const app = createApp();
	const stopCleanup = import.meta.main ? scheduleCleanup() : undefined;

	const server = app.listen(p, ({ hostname, port: boundPort }) => {
		appLogger.log(
			`Elysia is running at http://${hostname}:${boundPort}`,
			"Buddy",
		);
		appLogger.log(
			`Elysia listening on http://${hostname}:${boundPort} (pid ${process.pid})`,
			"Server",
		);
		appLogger.log(
			`Docs: http://${hostname}:${boundPort}/docs | Auth: http://${hostname}:${boundPort}${appConfig.authBasePath}`,
			"Server",
		);
	});

	let stopping = false;
	const shutdown = async (signal: string) => {
		if (stopping) return;
		stopping = true;
		let failed = false;
		setTimeout(() => process.exit(1), 7000).unref();
		appLogger.warn(`Received ${signal}, shutting down gracefully`, "Server");
		try {
			await Promise.all([server.stop(false), stopCleanup?.()]);
		} catch (err) {
			failed = true;
			appLogger.error(`Error stopping server: ${err}`, "Server");
		}

		try {
			await prisma.$disconnect();
		} catch (err) {
			failed = true;
			appLogger.error(`Error disconnecting Prisma: ${err}`, "Server");
		}

		process.exit(failed ? 1 : 0);
	};

	for (const signal of ["SIGINT", "SIGTERM"]) {
		process.on(signal, () => {
			void shutdown(signal);
		});
	}

	return server;
};

if (import.meta.main) {
	startServer();
}
