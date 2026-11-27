import { randomUUID } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { createServer } from 'node:http';
import { extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(fileURLToPath(new URL('.', import.meta.url)));
const PORT = Number(process.env.PORT) || 3000;
const MAX_BODY_BYTES = 16 * 1024;
const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24;
const SESSION_MAX_AGE_MS = SESSION_MAX_AGE_SECONDS * 1000;

const products = [
	{ id: 'linen-tote', name: 'Linen Market Tote', description: 'Washed European linen', priceCents: 3800, artClass: 'art-linen', tag: 'Bestseller' },
	{ id: 'forma-vase', name: 'Forma Bud Vase', description: 'Hand-finished stoneware', priceCents: 4600, artClass: 'art-ceramic' },
	{ id: 'morning-candle', name: 'Slow Morning Candle', description: 'Cedar, fig & warm amber', priceCents: 3200, artClass: 'art-light', tag: 'New' },
	{ id: 'serving-bowl', name: 'Sunday Serving Bowl', description: 'Hand-thrown stoneware', priceCents: 5800, artClass: 'art-bowl' },
];
const productById = new Map(products.map((product) => [product.id, product]));
const carts = new Map();
const publicFiles = new Map([
	['/', 'index.html'],
	['/index.html', 'index.html'],
	['/styles.css', 'styles.css'],
	['/storefront.js', 'storefront.js'],
]);

class ApiError extends Error {
	constructor(status, message) {
		super(message);
		this.status = status;
	}
}

function sendJson(response, status, data) {
	response.writeHead(status, {
		'Cache-Control': 'no-store',
		'Content-Type': 'application/json; charset=utf-8',
	});
	response.end(JSON.stringify(data));
}

function getCartSession(request, response) {
	const cookie = request.headers.cookie
		?.split(';')
		.map((part) => part.trim())
		.find((part) => part.startsWith('store_session='));
	let sessionId = cookie?.slice('store_session='.length);
	let session = sessionId && /^[\da-f-]{36}$/i.test(sessionId) ? carts.get(sessionId) : null;

	if (!session || Date.now() - session.lastAccess > SESSION_MAX_AGE_MS) {
		const now = Date.now();
		for (const [id, existing] of carts) {
			if (now - existing.lastAccess > SESSION_MAX_AGE_MS) carts.delete(id);
		}
		sessionId = randomUUID();
		session = { items: new Map(), lastAccess: now };
		carts.set(sessionId, session);
		const secure = request.socket.encrypted ? '; Secure' : '';
		response.setHeader(
			'Set-Cookie',
			`store_session=${sessionId}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_MAX_AGE_SECONDS}${secure}`,
		);
	}

	session.lastAccess = Date.now();
	return session;
}

function formatCart(session) {
	const items = [...session.items.entries()].map(([productId, quantity]) => {
		const product = productById.get(productId);
		return {
			productId,
			name: product.name,
			priceCents: product.priceCents,
			quantity,
			lineTotalCents: product.priceCents * quantity,
		};
	});

	return {
		items,
		itemCount: items.reduce((count, item) => count + item.quantity, 0),
		subtotalCents: items.reduce((total, item) => total + item.lineTotalCents, 0),
	};
}

function readJson(request) {
	return new Promise((resolveBody, reject) => {
		const chunks = [];
		let size = 0;
		let tooLarge = false;

		request.on('data', (chunk) => {
			size += Buffer.byteLength(chunk);
			if (size > MAX_BODY_BYTES) {
				tooLarge = true;
				chunks.length = 0;
				return;
			}
			if (!tooLarge) chunks.push(chunk);
		});
		request.on('end', () => {
			if (tooLarge) {
				reject(new ApiError(413, 'Request body is too large'));
				return;
			}
			try {
				resolveBody(JSON.parse(Buffer.concat(chunks).toString('utf8')));
			} catch {
				reject(new ApiError(400, 'Request body must be valid JSON'));
			}
		});
		request.on('error', reject);
	});
}

async function handleApi(request, response, pathname) {
	if (request.method === 'GET' && pathname === '/api/products') {
		sendJson(response, 200, { products });
		return;
	}

	if (request.method === 'GET' && pathname === '/health') {
		sendJson(response, 200, { status: 'ok' });
		return;
	}

	if (pathname === '/api/cart' || pathname.startsWith('/api/cart/')) {
		const session = getCartSession(request, response);

		if (request.method === 'GET' && pathname === '/api/cart') {
			sendJson(response, 200, formatCart(session));
			return;
		}

		if (request.method === 'DELETE' && pathname === '/api/cart') {
			session.items.clear();
			sendJson(response, 200, formatCart(session));
			return;
		}

		if (pathname === '/api/cart/items' && request.method === 'POST') {
			const body = await readJson(request);
			if (!body || typeof body !== 'object' || Array.isArray(body)) {
				throw new ApiError(400, 'Request body must be a JSON object');
			}
			const quantity = body.quantity ?? 1;
			if (typeof body.productId !== 'string' || !productById.has(body.productId)) {
				throw new ApiError(400, 'Choose a valid product');
			}
			if (!Number.isInteger(quantity) || quantity < 1 || quantity > 99) {
				throw new ApiError(400, 'Quantity must be a whole number between 1 and 99');
			}
			const nextQuantity = (session.items.get(body.productId) ?? 0) + quantity;
			if (nextQuantity > 99) throw new ApiError(400, 'A maximum of 99 of each item can be added');
			session.items.set(body.productId, nextQuantity);
			sendJson(response, 201, formatCart(session));
			return;
		}

		const itemMatch = pathname.match(/^\/api\/cart\/items\/([\da-z-]+)$/i);
		if (itemMatch && request.method === 'PATCH') {
			const productId = itemMatch[1];
			if (!productById.has(productId) || !session.items.has(productId)) {
				throw new ApiError(404, 'That item is not in your bag');
			}
			const body = await readJson(request);
			if (!body || typeof body !== 'object' || Array.isArray(body)) {
				throw new ApiError(400, 'Request body must be a JSON object');
			}
			if (!Number.isInteger(body.quantity) || body.quantity < 1 || body.quantity > 99) {
				throw new ApiError(400, 'Quantity must be a whole number between 1 and 99');
			}
			session.items.set(productId, body.quantity);
			sendJson(response, 200, formatCart(session));
			return;
		}

		if (itemMatch && request.method === 'DELETE') {
			if (!session.items.delete(itemMatch[1])) throw new ApiError(404, 'That item is not in your bag');
			sendJson(response, 200, formatCart(session));
			return;
		}
	}

	throw new ApiError(404, 'Not found');
}

function serveStatic(response, pathname, method) {
	const filename = publicFiles.get(pathname);
	if (!filename) return false;

	const filePath = resolve(ROOT, filename);
	if (!filePath.startsWith(`${ROOT}${sep}`)) return false;

	const contentTypes = {
		'.css': 'text/css; charset=utf-8',
		'.html': 'text/html; charset=utf-8',
		'.js': 'text/javascript; charset=utf-8',
	};
	response.writeHead(200, {
		'Cache-Control': 'no-cache',
		'Content-Type': contentTypes[extname(filePath)] ?? 'application/octet-stream',
		'X-Content-Type-Options': 'nosniff',
	});

	if (method === 'HEAD') {
		response.end();
	} else {
		createReadStream(filePath).pipe(response);
	}
	return true;
}

export function createAppServer() {
	return createServer(async (request, response) => {
		try {
			const url = new URL(request.url, 'http://localhost');
			if (url.pathname.startsWith('/api/') || url.pathname === '/health') {
				await handleApi(request, response, url.pathname);
				return;
			}
			if ((request.method === 'GET' || request.method === 'HEAD') && serveStatic(response, url.pathname, request.method)) {
				return;
			}
			sendJson(response, 404, { error: 'Not found' });
		} catch (error) {
			if (error instanceof ApiError) {
				sendJson(response, error.status, { error: error.message });
				return;
			}
			console.error('Request failed:', error);
			if (!response.headersSent) sendJson(response, 500, { error: 'An unexpected server error occurred' });
			else response.destroy(error);
		}
	});
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
	const server = createAppServer();
	server.listen(PORT, () => {
		console.log(`Storefront listening on http://localhost:${PORT}`);
	});
}
