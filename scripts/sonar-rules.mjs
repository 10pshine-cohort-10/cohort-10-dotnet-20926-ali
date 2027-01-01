// Sets up this project's SonarQube rules: "Sonar way" plus limits on size and complexity.
// Needs SONAR_HOST_URL and a SONAR_TOKEN that may administer quality profiles.
const host = process.env.SONAR_HOST_URL
const headers = { Authorization: `Basic ${Buffer.from(`${process.env.SONAR_TOKEN}:`).toString('base64')}` }
const name = 'Task Manager'

// S104: long files. S138: long functions. S1067: complex expressions.
const extraRules = {
  cs: ['csharpsquid:S104', 'csharpsquid:S138', 'csharpsquid:S1067'],
  js: ['javascript:S104', 'javascript:S138', 'javascript:S1067'],
}

// Failures show up on the run page.
process.on('uncaughtException', (error) => {
  console.log(`::error title=SonarQube rules::${error.message}`)
  process.exit(1)
})

const call = async (path, params, method = 'POST') => {
  const response = await fetch(`${host}/api/qualityprofiles/${path}?${new URLSearchParams(params)}`, { method, headers })
  const text = await response.text()
  if (!response.ok) throw new Error(`${path}: ${response.status} ${text}`)
  return text ? JSON.parse(text) : null
}

for (const [language, rules] of Object.entries(extraRules)) {
  const profile = { language, qualityProfile: name }
  const { profiles } = await call('search', profile, 'GET')
  const { key } = profiles[0] ?? (await call('create', { language, name })).profile
  await call('change_parent', { ...profile, parentQualityProfile: 'Sonar way' })
  for (const rule of rules) await call('activate_rule', { key, rule })
  await call('set_default', profile)
  console.log(`${language}: "${name}" is Sonar way plus ${rules.join(', ')}`)
}
