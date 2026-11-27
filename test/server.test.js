import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createAppServer } from '../index.js';

const server = createAppServer();
let baseUrl;

before(async () => {
	await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
	baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
	await new Promise((resolve, reject) => {
		server.close((error) => error ? reject(error) : resolve());
		server.closeAllConnections();
	});
});

test('serves the storefront and product catalog', async () => {
	const health = await fetch(`${baseUrl}/health`);
	assert.deepEqual(await health.json(), { status: 'ok' });

	const page = await fetch(baseUrl);
	assert.equal(page.status, 200);
	assert.match(page.headers.get('content-type'), /text\/html/);

	const response = await fetch(`${baseUrl}/api/products`);
	const data = await response.json();
	assert.equal(response.status, 200);
	assert.equal(data.products.length, 4);
	assert.equal(data.products[0].id, 'linen-tote');
});

test('keeps shopping bags separate and supports item updates', async () => {
	const firstCart = await fetch(`${baseUrl}/api/cart`);
	const cookie = firstCart.headers.get('set-cookie').split(';')[0];
	assert.deepEqual((await firstCart.json()).items, []);

	const added = await fetch(`${baseUrl}/api/cart/items`, {
		method: 'POST',
		headers: { Cookie: cookie, 'Content-Type': 'application/json' },
		body: JSON.stringify({ productId: 'linen-tote', quantity: 2 }),
	});
	const addedCart = await added.json();
	assert.equal(added.status, 201);
	assert.equal(addedCart.itemCount, 2);
	assert.equal(addedCart.subtotalCents, 7600);

	const otherCart = await fetch(`${baseUrl}/api/cart`);
	assert.equal((await otherCart.json()).itemCount, 0);

	const updated = await fetch(`${baseUrl}/api/cart/items/linen-tote`, {
		method: 'PATCH',
		headers: { Cookie: cookie, 'Content-Type': 'application/json' },
		body: JSON.stringify({ quantity: 3 }),
	});
	assert.equal((await updated.json()).itemCount, 3);

	const removed = await fetch(`${baseUrl}/api/cart/items/linen-tote`, {
		method: 'DELETE',
		headers: { Cookie: cookie },
	});
	assert.equal((await removed.json()).itemCount, 0);
});

test('rejects invalid cart items and quantities', async () => {
	const invalidProduct = await fetch(`${baseUrl}/api/cart/items`, {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify({ productId: 'not-a-product', quantity: 1 }),
	});
	assert.equal(invalidProduct.status, 400);
	assert.match((await invalidProduct.json()).error, /valid product/);

	const invalidBody = await fetch(`${baseUrl}/api/cart/items`, {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: 'null',
	});
	assert.equal(invalidBody.status, 400);
	assert.match((await invalidBody.json()).error, /JSON object/);
});
