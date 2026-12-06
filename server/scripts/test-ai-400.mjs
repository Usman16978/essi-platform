const key = process.env.AI_API_KEY;
async function tryReq(label, body) {
  const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
    body: JSON.stringify(body),
  });
  const text = await res.text();
  console.log(label, '->', res.status, text.slice(0, 200));
}
await tryReq('with response_format', {
  model: 'openai/gpt-oss-20b',
  messages: [{ role: 'user', content: 'Return JSON {"a":1}' }],
  max_tokens: 50,
  response_format: { type: 'json_object' },
});
await tryReq('plain', {
  model: 'openai/gpt-oss-20b',
  messages: [{ role: 'user', content: 'Return JSON {"a":1}' }],
  max_tokens: 50,
});
