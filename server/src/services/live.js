const clients = new Set()

// Server-sent events: each open page gets a short "what changed" message and reloads that data itself.
export function streamUpdates(req, res) {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  })
  res.write('retry: 3000\n\n')
  const keepAlive = setInterval(() => res.write(': ping\n\n'), 25_000)
  clients.add(res)
  req.on('close', () => {
    clearInterval(keepAlive)
    clients.delete(res)
  })
}

export function publish(...topics) {
  const message = `event: change\ndata: ${JSON.stringify({ topics })}\n\n`
  for (const res of clients) res.write(message)
}
