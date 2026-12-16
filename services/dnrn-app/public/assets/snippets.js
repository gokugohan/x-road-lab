'use strict';
// Short examples of how a consumer application calls an operation through its
// own Security Server. They are built from the OpenAPI description, so the
// address, headers and body always match it.
//
//   CallSnippets.all({ method, url, headers: [[name, value]], body, answer })
//     -> [{ id, label, text }]

window.CallSnippets = (() => {
  const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
  const quoted = (q) => (s) => q + String(s).replace(/\\/g, '\\\\').split(q).join('\\' + q) + q;
  const single = quoted("'");
  const double = quoted('"');

  // Writes a JSON value in the syntax of a language, indented by `pad`.
  function literal(v, lang, pad) {
    if (isObject(v) || Array.isArray(v)) {
      const [open, close] = isObject(v) ? lang.object : lang.array;
      const inner = pad + '    ';
      const rows = isObject(v)
        ? Object.entries(v).map(([k, x]) => inner + lang.pair(k, literal(x, lang, inner)))
        : v.map((x) => inner + literal(x, lang, inner));
      return `${open}\n${rows.join(',\n')}${lang.lastComma ? ',' : ''}\n${pad}${close}`;
    }
    if (typeof v === 'string') return lang.string(v);
    return lang.words?.[String(v)] ?? String(v);
  }

  const PYTHON = { object: ['{', '}'], array: ['[', ']'], pair: (k, v) => `${double(k)}: ${v}`, string: double, lastComma: true, words: { true: 'True', false: 'False', null: 'None' } };
  const PHP = { object: ['[', ']'], array: ['[', ']'], pair: (k, v) => `${single(k)} => ${v}`, string: single, lastComma: true };
  const CSHARP = { object: ['new {', '}'], array: ['new[] {', '}'], pair: (k, v) => `${k} = ${v}`, string: double };
  const JS = { object: ['{', '}'], array: ['[', ']'], pair: (k, v) => `${/^[A-Za-z_$][\w$]*$/.test(k) ? k : single(k)}: ${v}`, string: single, lastComma: true };

  const capital = (s) => s[0].toUpperCase() + s.slice(1);

  function python({ method, url, headers, body, answer }) {
    return `import requests

response = requests.${method}(
    ${double(url)},
    headers=${literal(Object.fromEntries(headers), PYTHON, '    ')},${body === undefined ? '' : `
    json=${literal(body, PYTHON, '    ')},`}
    timeout=30,
)
response.raise_for_status()
result = response.json()${answer ? `  # ${answer}` : ''}`;
  }

  function laravel({ method, url, headers, body, answer }) {
    return `use Illuminate\\Support\\Facades\\Http;

$result = Http::timeout(30)
    ->withHeaders(${literal(Object.fromEntries(headers), PHP, '    ')})
    ->${method}(${single(url)}${body === undefined ? '' : `, ${literal(body, PHP, '    ')}`})
    ->throw()
    ->json();${answer ? `  // ${answer}` : ''}`;
  }

  function dotnet({ method, url, headers, body, answer }) {
    return `using System.Net.Http.Json;
using System.Text.Json;

using var client = new HttpClient { Timeout = TimeSpan.FromSeconds(30) };
using var request = new HttpRequestMessage(HttpMethod.${capital(method)}, ${double(url)});
${headers.map(([k, v]) => `request.Headers.Add(${double(k)}, ${double(v)});`).join('\n')}${body === undefined ? '' : `
request.Content = JsonContent.Create(${literal(body, CSHARP, '')});`}

using var response = await client.SendAsync(request);
response.EnsureSuccessStatusCode();
var result = await response.Content.ReadFromJsonAsync<JsonElement>();${answer ? `  // ${answer}` : ''}`;
  }

  function node({ method, url, headers, body, answer }) {
    const all = Object.fromEntries(body === undefined ? headers : [...headers, ['Content-Type', 'application/json']]);
    return `const response = await fetch(${single(url)}, {
    method: ${single(method.toUpperCase())},
    headers: ${literal(all, JS, '    ')},${body === undefined ? '' : `
    body: JSON.stringify(${literal(body, JS, '    ')}),`}
    signal: AbortSignal.timeout(30000),
});
if (!response.ok) throw new Error(\`HTTP \${response.status}\`);
const result = await response.json();${answer ? `  // ${answer}` : ''}`;
  }

  const LANGUAGES = [['python', 'Python', python], ['laravel', 'Laravel', laravel], ['dotnet', '.NET', dotnet], ['node', 'Node.js', node]];

  const all = (call) => LANGUAGES.map(([id, label, write]) => ({ id, label, text: write(call) }));
  return { all };
})();
