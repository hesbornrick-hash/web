import { createServer } from 'node:http';

const PORT = Number(process.env.PORT) || 3000;

const server = createServer((request, response) => {
	response.setHeader('Content-Type', 'application/json; charset=utf-8');

	if (request.method === 'GET' && request.url === '/health') {
		response.writeHead(200);
		response.end(JSON.stringify({ status: 'ok' }));
		return;
	}

	response.writeHead(404);
	response.end(JSON.stringify({ error: 'Not found' }));
});

server.listen(PORT, () => {
	console.log(`Server listening on http://localhost:${PORT}`);
});
