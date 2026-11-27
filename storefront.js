const productsElement = document.getElementById('products');
const cartCountElement = document.getElementById('cart-count');
const cartButton = document.getElementById('open-cart');
const cartDialog = document.getElementById('cart-dialog');
const cartItemsElement = document.getElementById('cart-items');
const cartSubtotalElement = document.getElementById('cart-subtotal');
const clearCartButton = document.getElementById('clear-cart');
const toast = document.getElementById('toast');
const currency = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });

let cart = { items: [], itemCount: 0, subtotalCents: 0 };
let cartBusy = false;
let toastTimer;

async function request(path, options = {}) {
	const response = await fetch(path, {
		...options,
		headers: {
			...(options.body ? { 'Content-Type': 'application/json' } : {}),
			...options.headers,
		},
	});
	const data = await response.json();
	if (!response.ok) throw new Error(data.error || `Request failed (${response.status})`);
	return data;
}

function formatPrice(cents) {
	return currency.format(cents / 100);
}

function showToast(message) {
	toast.textContent = message;
	toast.classList.add('show');
	clearTimeout(toastTimer);
	toastTimer = setTimeout(() => toast.classList.remove('show'), 2600);
}

function renderProducts(products) {
	productsElement.replaceChildren();

	for (const product of products) {
		const card = document.createElement('article');
		card.className = 'product-card';

		const art = document.createElement('div');
		art.className = `product-art ${product.artClass}`;
		if (product.tag) {
			const tag = document.createElement('span');
			tag.className = 'tag';
			tag.textContent = product.tag;
			art.append(tag);
		}
		const shape = document.createElement('div');
		shape.className = 'product-shape';
		art.append(shape);

		const info = document.createElement('div');
		info.className = 'product-info';
		const details = document.createElement('div');
		const name = document.createElement('h3');
		name.textContent = product.name;
		const description = document.createElement('p');
		description.textContent = product.description;
		details.append(name, description);
		const price = document.createElement('span');
		price.className = 'price';
		price.textContent = formatPrice(product.priceCents);
		info.append(details, price);

		const addButton = document.createElement('button');
		addButton.className = 'add-button';
		addButton.type = 'button';
		addButton.dataset.addProduct = product.id;
		addButton.dataset.productName = product.name;
		addButton.textContent = 'Add to bag';
		card.append(art, info, addButton);
		productsElement.append(card);
	}
}

function renderCart() {
	cartCountElement.textContent = String(cart.itemCount);
	cartButton.setAttribute(
		'aria-label',
		`Open shopping bag, ${cart.itemCount} ${cart.itemCount === 1 ? 'item' : 'items'}`,
	);
	cartSubtotalElement.textContent = formatPrice(cart.subtotalCents);
	clearCartButton.disabled = cartBusy || cart.items.length === 0;
	cartItemsElement.replaceChildren();

	if (cart.items.length === 0) {
		const empty = document.createElement('p');
		empty.className = 'empty-cart';
		empty.textContent = 'Your bag is empty. Find something you love in the collection.';
		cartItemsElement.append(empty);
		return;
	}

	for (const item of cart.items) {
		const row = document.createElement('article');
		row.className = 'cart-item';

		const details = document.createElement('div');
		const name = document.createElement('h3');
		name.textContent = item.name;
		const price = document.createElement('p');
		price.textContent = `${formatPrice(item.priceCents)} each`;
		details.append(name, price);

		const lineTotal = document.createElement('span');
		lineTotal.className = 'cart-item-price';
		lineTotal.textContent = formatPrice(item.lineTotalCents);

		const controls = document.createElement('div');
		controls.className = 'cart-item-controls';
		const decrease = document.createElement('button');
		decrease.className = 'quantity-control';
		decrease.type = 'button';
		decrease.dataset.cartAction = 'decrease';
		decrease.dataset.productId = item.productId;
		decrease.setAttribute('aria-label', `Decrease ${item.name} quantity`);
		decrease.textContent = '−';
		decrease.disabled = cartBusy || item.quantity <= 1;
		const quantity = document.createElement('span');
		quantity.textContent = String(item.quantity);
		const increase = document.createElement('button');
		increase.className = 'quantity-control';
		increase.type = 'button';
		increase.dataset.cartAction = 'increase';
		increase.dataset.productId = item.productId;
		increase.setAttribute('aria-label', `Increase ${item.name} quantity`);
		increase.textContent = '+';
		increase.disabled = cartBusy || item.quantity >= 99;
		const remove = document.createElement('button');
		remove.className = 'remove-item';
		remove.type = 'button';
		remove.dataset.cartAction = 'remove';
		remove.dataset.productId = item.productId;
		remove.textContent = 'Remove';
		remove.disabled = cartBusy;
		controls.append(decrease, quantity, increase, remove);
		row.append(details, lineTotal, controls);
		cartItemsElement.append(row);
	}
}

async function updateCart(action, successMessage) {
	if (cartBusy) return;
	cartBusy = true;
	renderCart();
	try {
		cart = await action();
		renderCart();
		if (successMessage) showToast(successMessage);
	} catch (error) {
		showToast(error.message);
	} finally {
		cartBusy = false;
		renderCart();
	}
}

document.addEventListener('click', (event) => {
	const target = event.target.closest?.('button');
	if (!target) return;

	if (target.matches('[data-add-product]')) {
		updateCart(
			() => request('/api/cart/items', {
				method: 'POST',
				body: JSON.stringify({ productId: target.dataset.addProduct }),
			}),
			`${target.dataset.productName} added to your bag`,
		);
		return;
	}

	if (target === cartButton) {
		cartDialog.showModal();
		updateCart(() => request('/api/cart'));
		return;
	}

	if (target.hasAttribute('data-cart-close')) {
		cartDialog.close();
		return;
	}

	if (target.matches('[data-cart-action]')) {
		const { cartAction, productId } = target.dataset;
		const item = cart.items.find((entry) => entry.productId === productId);
		if (!item) return;
		if (cartAction === 'remove') {
			updateCart(() => request(`/api/cart/items/${productId}`, { method: 'DELETE' }));
		} else {
			const quantity = item.quantity + (cartAction === 'increase' ? 1 : -1);
			updateCart(() => request(`/api/cart/items/${productId}`, {
				method: 'PATCH',
				body: JSON.stringify({ quantity }),
			}));
		}
		return;
	}

	if (target === clearCartButton) {
		updateCart(() => request('/api/cart', { method: 'DELETE' }), 'Your bag has been cleared');
	}
});

cartDialog.addEventListener('click', (event) => {
	if (event.target === cartDialog) cartDialog.close();
});

async function initialize() {
	try {
		const data = await request('/api/products');
		renderProducts(data.products);
	} catch (error) {
		productsElement.textContent = `The collection could not be loaded. ${error.message}`;
	}

	try {
		cart = await request('/api/cart');
		renderCart();
	} catch (error) {
		showToast(`Your bag could not be loaded. ${error.message}`);
	}
}

initialize();
