// Prints the SonarQube result of the CI run, and fails on bugs, vulnerabilities or a failed quality gate.
const host = process.env.SONAR_HOST_URL
const headers = { Authorization: `Basic ${Buffer.from(`${process.env.SONAR_TOKEN}:`).toString('base64')}` }
const key = 'cohort-10-dotnet-20926-ali'

// Failures show up on the run page.
process.on('uncaughtException', (error) => {
  console.log(`::error title=SonarQube report::${error.message}`)
  process.exit(1)
})

const get = async (path) => {
  const response = await fetch(`${host}${path}`, { headers })
  if (!response.ok) throw new Error(`${path}: ${response.status}`)
  return response.json()
}

// The server processes the upload after the scanner returns.
let analysis
for (let attempt = 0; attempt < 60 && !analysis; attempt++) {
  const { queue, current } = await get(`/api/ce/component?component=${key}`)
  if (queue.length === 0 && current) analysis = current
  else await new Promise((resolve) => setTimeout(resolve, 3000))
}
if (analysis?.status !== 'SUCCESS') throw new Error(`The analysis did not finish: ${analysis?.status ?? 'timed out'}`)

const gate = await get(`/api/qualitygates/project_status?projectKey=${key}`)
const metrics = 'bugs,vulnerabilities,code_smells,security_hotspots,coverage,duplicated_lines_density'
const { component } = await get(`/api/measures/component?component=${key}&metricKeys=${metrics}`)
// The most severe issues come first, and what does not fit in one page is counted.
const { issues, paging } = await get(`/api/issues/search?componentKeys=${key}&resolved=false&ps=100&s=SEVERITY&asc=false`)
const { hotspots, paging: hotspotPaging } = await get(`/api/hotspots/search?project=${key}&ps=100`)
const unlisted = paging.total - issues.length + hotspotPaging.total - hotspots.length
const { profiles } = await get(`/api/qualityprofiles/search?project=${key}`)

const where = (component_, line) => `${component_.replace(`${key}:`, '')}:${line ?? '-'}`
const lines = [
  `Quality gate: ${gate.projectStatus.status}`,
  `Rules: ${profiles.map((p) => `${p.language}=${p.name} (${p.activeRuleCount})`).join(', ')}`,
  component.measures.map((m) => `${m.metric}=${m.value}`).join(' '),
  ...(unlisted > 0 ? [`${unlisted} more issues or hotspots are not listed here.`] : []),
  // Informational notes go last, so they never hide a real problem.
  ...issues.toSorted((a, b) => Number(a.severity === 'INFO') - Number(b.severity === 'INFO')).map((i) => `${i.severity} ${i.rule} ${where(i.component, i.line)} ${i.message}`),
  ...hotspots.map((h) => `HOTSPOT ${h.ruleKey} ${where(h.component, h.line)} ${h.message}`),
]
console.log(lines.join('\n'))

// An annotation is cut after about 4000 characters, so send a long report in parts.
const parts = ['']
for (const line of lines) {
  if (parts.at(-1).length + line.length > 3500) parts.push('')
  parts[parts.length - 1] += `${line.replaceAll('%', '%25')}%0A`
}
parts.slice(0, 8).forEach((part, index) => console.log(`::notice title=SonarQube ${index + 1}::${part}`))
// The gate only judges new code, and a first analysis on a fresh server may have none.
const count = (metric) => Number(component.measures.find((m) => m.metric === metric)?.value ?? 0)
if (gate.projectStatus.status === 'ERROR' || count('bugs') > 0 || count('vulnerabilities') > 0) process.exit(1)
