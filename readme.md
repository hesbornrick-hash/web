# Form & Field Storefront

Responsive storefront with a small Node.js server and a first-party JSON API. No external packages or API keys are required.

## Features

- Product catalog loaded from the server
- Per-browser shopping bag with quantity changes and removal
- Responsive layout for desktop and mobile screens
- Same-origin API, so no CORS or third-party credentials are needed

## Getting Started

Requires Node.js 20 or later. From the project folder run:

```sh
npm start
```

Then open `http://localhost:3000`. To use another port, set the `PORT` environment variable. Run the API tests with `npm test`.

## API

- `GET /health` - server health check
- `GET /api/products` - product catalog
- `GET /api/cart` - current browser's bag
- `POST /api/cart/items` - add an item (`{"productId":"linen-tote","quantity":1}`)
- `PATCH /api/cart/items/:productId` - set item quantity (`{"quantity":2}`)
- `DELETE /api/cart/items/:productId` - remove an item
- `DELETE /api/cart` - empty the bag

Cart data is held in server memory and is cleared when the server restarts. This is a working local/demo integration, not a production checkout.

## Customization

Update the catalog in `index.js` and the matching product-art styles in `styles.css`. The current illustrated product visuals are CSS shapes. Connect a database and a trusted payment provider before accepting real orders; no payment details are collected by this demo.

## Deployment

Deploy with a Node.js host, then verify the product catalog and cart on desktop and mobile. Add durable storage, production session management, and payment processing before using it as a live shop.
