// Sets up this project's SonarQube rules: "Sonar way" plus limits on size and complexity.
// Needs SONAR_HOST_URL and a SONAR_TOKEN that may administer quality profiles.
const host = process.env.SONAR_HOST_URL
const headers = { Authorization: `Basic ${Buffer.from(`${process.env.SONAR_TOKEN}:`).toString('base64')}` }
const name = 'Task Manager'
const project = 'cohort-10-dotnet-20926-ali'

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
  const response = await fetch(`${host}/api/${path}?${new URLSearchParams(params)}`, { method, headers })
  const text = await response.text()
  if (!response.ok) throw new Error(`${path}: ${response.status} ${text}`)
  return text ? JSON.parse(text) : null
}

// Only this project gets the profile, so it has to exist before the first analysis.
const { components } = await call('projects/search', { projects: project }, 'GET')
if (components.length === 0) await call('projects/create', { project, name: 'Task Management Tool' })

for (const [language, rules] of Object.entries(extraRules)) {
  const profile = { language, qualityProfile: name }
  const { profiles } = await call('qualityprofiles/search', profile, 'GET')
  const found = profiles[0] ?? (await call('qualityprofiles/create', { language, name })).profile
  // A profile that projects already use is left as it is, so that no project's results change unasked.
  if (found.projectCount > 0 || found.isDefault) {
    console.log(`${language}: "${name}" is already in use and is not changed`)
  } else {
    await call('qualityprofiles/change_parent', { ...profile, parentQualityProfile: 'Sonar way' })
    for (const rule of rules) await call('qualityprofiles/activate_rule', { key: found.key, rule })
    console.log(`${language}: "${name}" is Sonar way plus ${rules.join(', ')}`)
  }
  await call('qualityprofiles/add_project', { ...profile, project })
}
