// Draws public/og.png and public/apple-touch-icon.png (a box with a check mark) with no image library. Run: bun scripts/images.ts
import { deflateSync } from "node:zlib";

type Rect = [x: number, y: number, w: number, h: number, rgb: number];

function crc(bytes: Uint8Array): number {
	let c = ~0;
	for (const byte of bytes) {
		c ^= byte;
		for (let i = 0; i < 8; i++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
	}
	return ~c >>> 0;
}

function chunk(type: string, data: Uint8Array): Buffer {
	const body = Buffer.concat([Buffer.from(type), data]);
	const out = Buffer.alloc(body.length + 8);
	out.writeUInt32BE(data.length, 0);
	body.copy(out, 4);
	out.writeUInt32BE(crc(body), out.length - 4);
	return out;
}

function png(width: number, height: number, rects: Rect[]): Buffer {
	const raw = Buffer.alloc(height * (width * 3 + 1));
	for (const [x, y, w, h, rgb] of rects)
		for (let row = y; row < y + h; row++)
			for (let col = x; col < x + w; col++)
				raw.writeUIntBE(rgb, row * (width * 3 + 1) + 1 + col * 3, 3);
	const header = Buffer.alloc(13);
	header.writeUInt32BE(width, 0);
	header.writeUInt32BE(height, 4);
	header.set([8, 2, 0, 0, 0], 8);
	return Buffer.concat([
		Buffer.from([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10]),
		chunk("IHDR", header),
		chunk("IDAT", deflateSync(raw)),
		chunk("IEND", new Uint8Array()),
	]);
}

/** A check mark as a staircase of small squares, scaled by `u`. */
function tick(x: number, y: number, u: number, rgb: number): Rect[] {
	const steps = [0, 1, 2, 3, 2, 1, 0, -1, -2, -3];
	return steps.map((dy, i) => [x + i * u, y + dy * u, u, u * 2, rgb]);
}

await Bun.write(
	"public/og.png",
	png(1200, 630, [[0, 0, 1200, 630, 0x1d4ed8], [350, 65, 500, 500, 0xffffff], ...tick(400, 300, 40, 0x1d4ed8)]),
);
await Bun.write(
	"public/apple-touch-icon.png",
	png(180, 180, [[0, 0, 180, 180, 0x1d4ed8], ...tick(40, 80, 10, 0xffffff)]),
);
