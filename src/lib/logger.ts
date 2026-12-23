import { appConfig } from "../config";

const levels = { debug: 0, info: 1, warn: 2, error: 3 };
type Fields = Record<string, string | number>;
type Level = keyof typeof levels;

const attributes = (fields: Fields) =>
	Object.entries(fields).map(([key, value]) => ({
		key,
		value: { stringValue: String(value) },
	}));

// OTLP/HTTP JSON. Only export selected metadata, never request bodies or exception messages.
export function errorPayload(message: string, fields: Fields) {
	return {
		resourceLogs: [
			{
				resource: {
					attributes: attributes({ "service.name": appConfig.appName }),
				},
				scopeLogs: [
					{
						scope: { name: "http" },
						logRecords: [
							{
								timeUnixNano: String(BigInt(Date.now()) * 1000000n),
								severityNumber: 17,
								severityText: "ERROR",
								body: { stringValue: message },
								attributes: attributes(fields),
							},
						],
					},
				],
			},
		],
	};
}

const pending = new Set<Promise<void>>();
export const flushErrors = () => Promise.allSettled(pending);
function write(
	level: Level,
	message: string,
	context: string,
	fields: Fields = {},
) {
	if (levels[level] < levels[appConfig.logLevel]) return;
	const meta = { context, pid: process.pid, ...fields };
	const line = JSON.stringify({
		time: new Date().toISOString(),
		service: appConfig.appName,
		level,
		message,
		...meta,
	});
	if (level === "error") console.error(line);
	else console.log(line);
	const endpoint = appConfig.errorEndpoint;
	if (level !== "error" || !endpoint || pending.size >= 10) return;
	const task = fetch(endpoint, {
		method: "POST",
		redirect: "error",
		headers: { "content-type": "application/json" },
		body: JSON.stringify(errorPayload(message, meta)),
		signal: AbortSignal.timeout(1500),
	})
		.then(async (response) => {
			await response.body?.cancel();
			if (!response.ok) throw new Error("export rejected");
		})
		.catch(() => write("warn", "Error export failed", "Telemetry"))
		.finally(() => pending.delete(task));
	pending.add(task);
}

export const appLogger = {
	log: (message: string, context: string, fields?: Fields) =>
		write("info", message, context, fields),
	warn: (message: string, context: string, fields?: Fields) =>
		write("warn", message, context, fields),
	error: (message: string, context: string, fields?: Fields) =>
		write("error", message, context, fields),
};
