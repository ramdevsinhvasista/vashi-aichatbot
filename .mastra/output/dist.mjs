import { WebSocketServer } from 'ws';
import { STATUS_CODES } from 'node:http';

//#region src/helper/websocket/index.ts
/**
* A context for controlling WebSockets
*/
/**
* Create a WebSocket adapter/helper
*/
const defineWebSocketHelper = (handler) => {
	return ((...args) => {
		if (typeof args[0] === "function") {
			const [createEvents, options] = args;
			return async function upgradeWebSocket(c, next) {
				const result = await handler(c, await createEvents(c), options);
				if (result) return result;
				await next();
			};
		} else {
			const [c, events, options] = args;
			return (async () => {
				const upgraded = await handler(c, events, options);
				if (!upgraded) throw new Error("Failed to upgrade WebSocket");
				return upgraded;
			})();
		}
	});
};

//#region src/events.ts
/**
* @link https://developer.mozilla.org/en-US/docs/Web/API/CloseEvent
*/
const CloseEvent = globalThis.CloseEvent ?? class extends Event {
	#eventInitDict;
	constructor(type, eventInitDict = {}) {
		super(type, eventInitDict);
		this.#eventInitDict = eventInitDict;
	}
	get wasClean() {
		return this.#eventInitDict.wasClean ?? false;
	}
	get code() {
		return this.#eventInitDict.code ?? 0;
	}
	get reason() {
		return this.#eventInitDict.reason ?? "";
	}
};
//#endregion
//#region src/index.ts
const generateConnectionSymbol = () => Symbol("connection");
/** @example `c.env[CONNECTION_SYMBOL_KEY]` */
const CONNECTION_SYMBOL_KEY = Symbol("CONNECTION_SYMBOL_KEY");
const rejectUpgradeRequest = (socket, status) => {
	if (socket.destroyed) return;
	socket.end(`HTTP/1.1 ${status.toString()} ${STATUS_CODES[status] ?? ""}\r\nConnection: close\r
Content-Length: 0\r
\r
`);
};
const validateRequestTarget = (target) => {
	const backslash = target.indexOf("\\");
	if (backslash !== -1) {
		const query = target.indexOf("?");
		if (query === -1 || backslash < query) throw new Error("Backslash in request path");
	}
};
const createUpgradeUrl = (request, baseUrl) => {
	const target = request.url ?? "/";
	validateRequestTarget(target);
	if (target.startsWith("http://") || target.startsWith("https://")) return new URL(target);
	if (target[0] !== "/") throw new Error("Invalid request target");
	if (baseUrl) return new URL(new URL(baseUrl).origin + target);
	const protocol = request.socket.encrypted ? "https" : "http";
	const base = new URL(`${protocol}://${request.headers.host ?? "localhost"}`);
	if (base.username || base.password || base.pathname !== "/" || base.search || base.hash) throw new Error("Invalid host header");
	return new URL(base.origin + target);
};
/**
* Create WebSockets for Node.js
* @param init Options
* @returns NodeWebSocket
*/
const createNodeWebSocket = (init) => {
	const wss = new WebSocketServer({ noServer: true });
	const waiterMap = /* @__PURE__ */ new Map();
	wss.on("connection", (ws, request) => {
		const waiter = waiterMap.get(request);
		if (waiter) {
			waiter.resolve(ws);
			waiterMap.delete(request);
		}
	});
	const rejectWaiter = (request) => {
		const waiter = waiterMap.get(request);
		if (waiter) {
			waiterMap.delete(request);
			waiter.reject(/* @__PURE__ */ new Error("WebSocket handshake aborted"));
		}
	};
	const nodeUpgradeWebSocket = (request, connectionSymbol) => {
		return new Promise((resolve, reject) => {
			waiterMap.set(request, {
				resolve,
				reject,
				connectionSymbol
			});
		});
	};
	return {
		wss,
		injectWebSocket(server) {
			server.on("upgrade", async (request, socket, head) => {
				if (request.headers.upgrade?.toLowerCase() !== "websocket") {
					if (server.listenerCount("upgrade") === 1) rejectUpgradeRequest(socket, 400);
					return;
				}
				const ignoreSocketError = () => {};
				const reclaimWaiterOnClose = () => rejectWaiter(request);
				socket.on("error", ignoreSocketError);
				socket.once("close", reclaimWaiterOnClose);
				let url;
				try {
					url = createUpgradeUrl(request, init.baseUrl);
				} catch {
					rejectUpgradeRequest(socket, 400);
					return;
				}
				const headers = new Headers();
				for (const key in request.headers) {
					const value = request.headers[key];
					if (!value) continue;
					headers.append(key, Array.isArray(value) ? value[0] : value);
				}
				const env = {
					incoming: request,
					outgoing: void 0
				};
				let response;
				try {
					response = await init.app.request(url, { headers }, env);
				} catch {
					rejectWaiter(request);
					rejectUpgradeRequest(socket, 500);
					return;
				}
				if (socket.destroyed) {
					rejectWaiter(request);
					return;
				}
				const waiter = waiterMap.get(request);
				if (!waiter || waiter.connectionSymbol !== env[CONNECTION_SYMBOL_KEY]) {
					rejectWaiter(request);
					rejectUpgradeRequest(socket, response.status);
					return;
				}
				wss.handleUpgrade(request, socket, head, (ws) => {
					socket.off("close", reclaimWaiterOnClose);
					socket.off("error", ignoreSocketError);
					wss.emit("connection", ws, request);
				});
			});
		},
		upgradeWebSocket: defineWebSocketHelper(async (c, events, options) => {
			if (c.req.header("upgrade")?.toLowerCase() !== "websocket") return;
			const connectionSymbol = generateConnectionSymbol();
			c.env[CONNECTION_SYMBOL_KEY] = connectionSymbol;
			(async () => {
				let ws;
				try {
					ws = await nodeUpgradeWebSocket(c.env.incoming, connectionSymbol);
				} catch {
					return;
				}
				const messagesReceivedInStarting = [];
				const bufferMessage = (data, isBinary) => {
					messagesReceivedInStarting.push([data, isBinary]);
				};
				ws.on("message", bufferMessage);
				const ctx = {
					binaryType: "arraybuffer",
					close(code, reason) {
						ws.close(code, reason);
					},
					protocol: ws.protocol,
					raw: ws,
					get readyState() {
						return ws.readyState;
					},
					send(source, opts) {
						ws.send(source, { compress: opts?.compress });
					},
					url: new URL(c.req.url)
				};
				try {
					events?.onOpen?.(new Event("open"), ctx);
				} catch (e) {
					(options?.onError ?? console.error)(e);
				}
				const handleMessage = (data, isBinary) => {
					const datas = Array.isArray(data) ? data : [data];
					for (const data of datas) try {
						events?.onMessage?.(new MessageEvent("message", { data: isBinary ? data instanceof ArrayBuffer ? data : data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) : data.toString("utf-8") }), ctx);
					} catch (e) {
						(options?.onError ?? console.error)(e);
					}
				};
				ws.off("message", bufferMessage);
				for (const message of messagesReceivedInStarting) handleMessage(...message);
				ws.on("message", (data, isBinary) => {
					handleMessage(data, isBinary);
				});
				ws.on("close", (code, reason) => {
					try {
						events?.onClose?.(new CloseEvent("close", {
							code,
							reason: reason.toString()
						}), ctx);
					} catch (e) {
						(options?.onError ?? console.error)(e);
					}
				});
				ws.on("error", (error) => {
					try {
						events?.onError?.(new ErrorEvent("error", { error }), ctx);
					} catch (e) {
						(options?.onError ?? console.error)(e);
					}
				});
			})();
			return new Response();
		})
	};
};

export { createNodeWebSocket };
