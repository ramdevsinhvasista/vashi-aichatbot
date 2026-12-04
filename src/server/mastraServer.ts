import 'dotenv/config';
import http from 'node:http';
import { mastra } from '../mastra/index';
import { runOfflineGreeting } from '../harness/Phase2/agents/greeting_agent/GreetingAgent';

const PORT = Number(process.env.MASTRA_PORT ?? 3001);

function sendJson(res: http.ServerResponse, status: number, data: unknown) {
  res.writeHead(status, {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
  });
  res.end(JSON.stringify(data));
}

function readBody(req: http.IncomingMessage): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
    });
    req.on('end', () => {
      try {
        resolve(raw ? (JSON.parse(raw) as Record<string, unknown>) : {});
      } catch (err) {
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

const server = http.createServer(async (req, res) => {
  if (req.method === 'OPTIONS') {
    sendJson(res, 204, {});
    return;
  }

  const url = req.url ?? '/';

  if (req.method === 'GET' && (url === '/' || url === '/api/health')) {
    sendJson(res, 200, {
      ok: true,
      service: 'VAShi Mastra API',
      endpoints: ['/api/health', '/api/greeting', '/api/chat'],
    });
    return;
  }

  if (req.method === 'POST' && url === '/api/greeting') {
    try {
      const result = await runOfflineGreeting();
      sendJson(res, 200, result);
    } catch (err) {
      sendJson(res, 500, {
        error: err instanceof Error ? err.message : String(err),
      });
    }
    return;
  }

  if (req.method === 'POST' && url === '/api/chat') {
    try {
      const body = await readBody(req);
      const message = typeof body.message === 'string' ? body.message : '';
      const agentId = typeof body.agentId === 'string' ? body.agentId : 'supervisorAgent';

      if (!message.trim()) {
        sendJson(res, 400, { error: 'message is required' });
        return;
      }

      const start = Date.now();
      const agent = mastra.getAgent(agentId as 'supervisorAgent');
      const result = await agent.generate(message);
      const durationMs = Date.now() - start;

      const rawUsage = (result as unknown as {
        usage?: { promptTokens?: number; completionTokens?: number; totalTokens?: number; inputTokens?: number; outputTokens?: number };
      })?.usage;
      const prompt = rawUsage?.promptTokens ?? rawUsage?.inputTokens ?? 0;
      const completion = rawUsage?.completionTokens ?? rawUsage?.outputTokens ?? 0;
      const total = rawUsage?.totalTokens ?? (prompt + completion);

      const rawToolCalls = (result as unknown as {
        toolCalls?: Array<{ toolName?: string; args?: unknown; payload?: { toolName?: string; args?: unknown } }>;
      })?.toolCalls ?? [];
      const toolCalls = rawToolCalls.map((tc) => ({
        toolName: tc.payload?.toolName ?? tc.toolName ?? 'unknown_tool',
        args: tc.payload?.args ?? tc.args,
      }));

      const rawToolResults = (result as unknown as {
        toolResults?: Array<{ toolName?: string; result?: unknown; payload?: { toolName?: string; result?: unknown } }>;
      })?.toolResults ?? [];
      const toolResults = rawToolResults.map((tr) => ({
        toolName: tr.payload?.toolName ?? tr.toolName ?? 'unknown_tool',
        result: tr.payload?.result ?? tr.result,
      }));

      sendJson(res, 200, {
        answer: result?.text ?? '(No response from agent)',
        agentId,
        durationMs,
        usage: { prompt, completion, total },
        toolCalls,
        toolResults,
      });
    } catch (err) {
      sendJson(res, 500, {
        error: err instanceof Error ? err.message : String(err),
      });
    }
    return;
  }

  sendJson(res, 404, { error: 'Not found' });
});

server.listen(PORT, () => {
  console.log(`[MastraServer] Running on http://localhost:${PORT}`);
});
