export const apiError = (status: number, code: string, message: string) =>
	Response.json({ code, message }, { status });
