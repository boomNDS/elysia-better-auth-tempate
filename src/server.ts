import { createApp } from "./app";
import { appConfig } from "./config";
import { scheduleCleanup } from "./jobs/cleanup";
import { appLogger, flushErrors } from "./lib/logger";
import { prisma } from "./lib/prisma";

const { port } = appConfig;

export const startServer = (p = port) => {
	const app = createApp();
	const stopCleanup = import.meta.main ? scheduleCleanup() : undefined;

	const server = app.listen(p, ({ hostname, port: boundPort }) => {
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
		} catch {
			failed = true;
			appLogger.error("Error stopping server", "Server");
		}

		try {
			await prisma.$disconnect();
		} catch {
			failed = true;
			appLogger.error("Error disconnecting Prisma", "Server");
		}

		await flushErrors();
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
