import { config } from '../config.js'

export const geminiIsConfigured = () => Boolean(config.gemini.apiKey)

// One call to Gemini's generateContent REST endpoint. The API key stays on the server.
// Throws on a network error, a timeout, an HTTP error or an empty answer, so callers can fall back.
export async function generateContent({ system, prompt, maxOutputTokens = 1024, json = false }) {
  const { apiKey, model, timeoutMs } = config.gemini
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const generationConfig = { maxOutputTokens }
    if (json) generationConfig.responseMimeType = 'application/json'
    const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
      body: JSON.stringify({
        system_instruction: { parts: [{ text: system }] },
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig,
      }),
      signal: controller.signal,
    })
    if (!response.ok) {
      const detail = (await response.text()).slice(0, 300)
      throw new Error(`Gemini returned HTTP ${response.status}: ${detail}`)
    }
    const data = await response.json()
    const candidate = data.candidates?.[0]
    const text = (candidate?.content?.parts ?? [])
      .filter((part) => part.text && !part.thought)
      .map((part) => part.text)
      .join('')
      .trim()
    if (!text) throw new Error(`Gemini returned no text (finish reason: ${candidate?.finishReason ?? 'unknown'}).`)
    return text
  } finally {
    clearTimeout(timer)
  }
}
