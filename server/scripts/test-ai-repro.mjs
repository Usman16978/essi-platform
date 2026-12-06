const key = process.env.AI_API_KEY;
const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
  body: JSON.stringify({
    model: 'openai/gpt-oss-20b',
    temperature: 0.3,
    max_tokens: 350,
    response_format: { type: 'json_object' },
    messages: [
      { role: 'system', content: 'Return strict JSON: {"intent":"x","draft":"y"}' },
      { role: 'user', content: 'Creator: Mila. She gave address, no ASIN.' },
    ],
  }),
});
console.log('status:', res.status);
console.log((await res.text()).slice(0, 400));
