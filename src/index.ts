import cluster, { type Worker } from "node:cluster";
import os from "node:os";
import process from "node:process";
import { appConfig } from "./config";
import { appLogger } from "./lib/logger";
import { startServer } from "./server";

const workers =
	appConfig.workers > 0 ? appConfig.workers : os.availableParallelism();
const port = appConfig.port;

if (cluster.isPrimary) {
	appLogger.log(
		`Primary ${process.pid} starting ${workers} workers on port ${port}`,
		"Cluster",
	);

	const active = new Set<Worker>();
	for (let i = 0; i < workers; i += 1) {
		active.add(cluster.fork());
	}

	let stopping = false;
	let failed = false;
	const shutdown = () => {
		if (stopping) return;
		stopping = true;
		appLogger.log("Draining workers", "Cluster");
		if (!active.size) process.exit(0);
		for (const worker of active) worker.process.kill("SIGTERM");
		setTimeout(() => {
			for (const worker of active) worker.process.kill("SIGKILL");
			process.exit(1);
		}, 8000).unref();
	};
	process.on("SIGTERM", shutdown);
	process.on("SIGINT", shutdown);
	cluster.on("exit", (worker, code, signal) => {
		active.delete(worker);
		if (stopping) {
			if (code !== 0) failed = true;
			if (!active.size) process.exit(failed ? 1 : 0);
			return;
		}
		appLogger.warn(
			`Worker ${worker.process.pid} exited (${signal ?? code ?? "unknown"}); restarting`,
			"Cluster",
		);
		active.add(cluster.fork());
	});
} else {
	startServer(port);
	appLogger.log(`Worker ${process.pid} ready`, "Cluster");
}
