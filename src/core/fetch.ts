// GET from a few fixed registry hosts: a time limit, a size cap, no redirects and a budget of subrequests. The hosts are
// constants in the code and only an encoded, validated package name goes into the path, so there is no address to vet
// (and no DNS lookup, which would cost a subrequest of its own).

export interface Got {
	/** 0 when there was no HTTP answer: timeout, network failure or the budget was spent. */
	status: number;
	bytes: Uint8Array;
	/** Set when the body was longer than the cap and only its start was read. */
	truncated?: boolean;
}

export type Get = (
	url: string,
	maxBytes: number,
	headers?: Record<string, string>,
) => Promise<Got>;

const NONE: Got = { status: 0, bytes: new Uint8Array() };

export function createGet(options: {
	userAgent: string;
	budget: number;
	/** Aborts every request of one check. */
	signal: AbortSignal;
	timeoutMs?: number;
}): Get & { left(): number } {
	const { userAgent, signal, timeoutMs = 5000 } = options;
	let left = options.budget;
	const get = async (
		url: string,
		maxBytes: number,
		headers: Record<string, string> = {},
	): Promise<Got> => {
		if (left <= 0 || signal.aborted) return NONE;
		left--;
		try {
			const response = await fetch(url, {
				redirect: "manual",
				signal: AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)]),
				headers: { ...headers, "user-agent": userAgent },
			});
			const chunks: Uint8Array[] = [];
			let size = 0;
			const reader = response.body?.getReader();
			while (reader && size <= maxBytes) {
				const { done, value } = await reader.read();
				if (done) break;
				chunks.push(value);
				size += value.byteLength;
			}
			const truncated = size > maxBytes;
			if (truncated) await reader?.cancel();
			const bytes = new Uint8Array(Math.min(size, maxBytes));
			let at = 0;
			for (const chunk of chunks) {
				const part = chunk.subarray(0, bytes.length - at);
				bytes.set(part, at);
				at += part.length;
			}
			return { status: response.status, bytes, ...(truncated && { truncated }) };
		} catch {
			return NONE;
		}
	};
	return Object.assign(get, { left: () => left });
}

/** At most `limit` of the tasks at once (a Worker holds 6 connections), results in order. */
export async function pool<T, R>(
	items: T[],
	limit: number,
	task: (item: T) => Promise<R>,
): Promise<R[]> {
	const out: R[] = new Array(items.length);
	let next = 0;
	await Promise.all(
		Array.from({ length: Math.min(limit, items.length) }, async () => {
			while (next < items.length) {
				const i = next++;
				out[i] = await task(items[i]);
			}
		}),
	);
	return out;
}
