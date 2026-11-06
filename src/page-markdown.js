/**
 * Markdown versions of the public pages, for `Accept: text/markdown`
 * (Markdown for Agents). Built from the same translation files the HTML pages
 * render, so the two cannot drift apart. The locale strings already use
 * Markdown emphasis (**bold**, `code`), so they are emitted as they are.
 */
import { SKILL_PATH } from './agent-skill.js';
import { isSiteNameValid } from '../lib/site';
import {
  defaultLocale,
  getTranslations,
  languages,
  localePath,
  locales,
} from '../lib/i18n';

const GITHUB_URL = 'https://github.com/taoyadev/protected-text';

const FAQ_KEYS = [
  'forgotPassword',
  'actuallyFree',
  'hackServers',
  'teamCollaboration',
  'takeUrl',
  'governmentRequest',
  'whyTrust',
  'protectedTextPro',
];

const PRO_FEATURE_KEYS = [
  'customDomains',
  'teamSharing',
  'apiAccess',
  'fileAttachments',
  'unlimitedRetention',
  'prioritySupport',
];

/**
 * True when the client asks for Markdown at least as strongly as for HTML.
 * Browsers never list text/markdown, so they keep getting HTML.
 */
export function prefersMarkdown(accept) {
  if (!accept) return false;
  let markdown = 0;
  let html = 0;
  for (const range of accept.toLowerCase().split(',')) {
    const [type, ...params] = range.split(';').map((part) => part.trim());
    const qParam = params.find((param) => param.startsWith('q='));
    const q = qParam ? Number(qParam.slice(2)) : 1;
    if (!Number.isFinite(q)) continue;
    if (type === 'text/markdown') markdown = Math.max(markdown, q);
    else if (type === 'text/html') html = Math.max(html, q);
  }
  return markdown > 0 && markdown >= html;
}

const section = (...lines) => lines.filter(Boolean).join('\n\n');
const bullet = (title, description) => `- **${title}**: ${description}`;

function languageLinks(origin, path) {
  return locales
    .map((lang) => `- [${languages[lang]}](${origin}${localePath(lang, path)})`)
    .join('\n');
}

function footer(t, origin, locale) {
  const f = t.landing.footer;
  return section(
    '---',
    f.about.description,
    `- [${t.common.brand.protectedTextPro}](${origin}${localePath(locale, '/pro')})`,
    `- GitHub: ${GITHUB_URL}`,
    `- ${f.security.title} ${f.security.description} ${f.contact.email}`,
    `- [Agent skill and API](${origin}${SKILL_PATH})`,
    `${f.bottom.license} ${f.bottom.disclaimer}`,
  );
}

export function homeMarkdown(locale, origin) {
  const t = getTranslations(locale);
  const l = t.landing;
  const why = l.why;
  const sec = l.security;
  const specs = sec.technical.specs;

  return `${section(
    `# ${l.hero.title} ${l.hero.titleHighlight}`,
    `*${l.hero.badge}*`,
    l.hero.subtitle,
    `${l.createSiteForm.label}: ${origin}${localePath(locale, '/')}${locale === defaultLocale ? '' : '/'}${l.createSiteForm.urlPlaceholder}`,
    `## ${l.highlights.heading}`,
    Object.values(l.highlights.items)
      .map((item) => bullet(item.title, item.description))
      .join('\n'),
    `## ${why.title}`,
    why.stats1,
    why.stats2,
    `### ${why.whatMakesDifferent.heading}`,
    why.whatMakesDifferent.paragraph1,
    why.whatMakesDifferent.paragraph2,
    `### ${why.howItWorks.heading}`,
    why.howItWorks.paragraph1,
    why.howItWorks.paragraph2,
    `### ${why.realTalk.heading}`,
    [why.realTalk.stat1, why.realTalk.stat2, why.realTalk.stat3, why.realTalk.stat4]
      .map((stat) => `- ${stat}`)
      .join('\n'),
    `*${why.realTalk.source}*`,
    `**${why.zeroKnowledge.badge}** ${why.zeroKnowledge.tagline}`,
    `## ${sec.title}`,
    sec.subtitle,
    Object.values(sec.items)
      .map((item) => bullet(item.title, item.description))
      .join('\n'),
    `### ${sec.technical.heading}`,
    sec.technical.subtitle,
    [specs.aes256, specs.pbkdf2, specs.uniqueSaltIV, specs.webCrypto]
      .map((spec) => bullet(spec.title, spec.description))
      .join('\n'),
    `${sec.technical.verifyNote} ${GITHUB_URL}`,
    `## ${l.conflictProtection.title}`,
    l.conflictProtection.description1,
    l.conflictProtection.description2,
    bullet(
      l.conflictProtection.versionHistory.title,
      l.conflictProtection.versionHistory.subtitle,
    ),
    `## ${l.features.title}`,
    l.features.subtitle,
    l.features.list.map((feature) => `- ${feature}`).join('\n'),
    `## ${l.gettingStarted.title}`,
    l.gettingStarted.subtitle,
    Object.values(l.gettingStarted.steps)
      .map((step, index) => `${index + 1}. **${step.title}**: ${step.description}`)
      .join('\n'),
    `## ${l.faq.title}`,
    l.faq.subtitle,
    ...FAQ_KEYS.map((key) => {
      const item = l.faq.questions[key];
      const link = item.linkText
        ? ` [${item.linkText}](${origin}${localePath(locale, '/pro')})`
        : '';
      return `### ${item.q}\n\n${item.a}${link}`;
    }),
    '## Languages',
    languageLinks(origin, '/'),
    footer(t, origin, locale),
  )}\n`;
}

export function proMarkdown(locale, origin) {
  const t = getTranslations(locale);
  const p = t.pro;
  return `${section(
    `# ${p.header.title}`,
    p.header.subtitle,
    p.header.description,
    `## ${p.features.sectionLabel}`,
    PRO_FEATURE_KEYS.map((key) =>
      bullet(p.features[key].title, p.features[key].description),
    ).join('\n'),
    `## ${p.feedbackForm.title}`,
    p.feedbackForm.subtitle,
    `${p.feedbackForm.emailNote} ${t.landing.footer.contact.email}`,
    `**${p.disclaimer.text}** ${p.disclaimer.subtext}`,
    '## Languages',
    languageLinks(origin, '/pro'),
    footer(t, origin, locale),
  )}\n`;
}

/**
 * A note page holds no readable content: the note is ciphertext that only the
 * password opens. Tell an agent how to read it instead of sending the editor.
 */
export function noteMarkdown(siteName, locale, origin) {
  const url = `${origin}${localePath(locale, `/${siteName}`)}`;
  return `${section(
    `# Protected Text note: ${siteName}`,
    `${url} is the address of an end-to-end encrypted note. Its text is not in this page, and the server cannot read it: only the note password decrypts it.`,
    [
      `- In a browser: open ${url} and enter the password.`,
      `- As an agent: \`POST ${origin}/api/load\` with \`{"siteName": "${siteName}"}\` returns the ciphertext; decrypt it locally with the password as described in ${origin}${SKILL_PATH}. Never send the password to any server.`,
      '- If no note has this name yet, opening the address in a browser creates one.',
    ].join('\n'),
  )}\n`;
}

/**
 * Markdown for a page path, or null when the path has no Markdown version
 * (assets, /en redirects, unknown pages). `note` marks note pages, which must
 * stay out of search indexes.
 */
export function markdownForPath(pathname, origin) {
  const segments = pathname.split('/').filter(Boolean);
  let locale = defaultLocale;
  if (locales.includes(segments[0])) {
    // /en… is a redirect to the unprefixed URL; let Next.js answer it.
    if (segments[0] === defaultLocale) return null;
    locale = segments.shift();
  }
  if (segments.length === 0) return { markdown: homeMarkdown(locale, origin), note: false };
  if (segments.length !== 1) return null;
  if (segments[0] === 'pro') return { markdown: proMarkdown(locale, origin), note: false };
  if (isSiteNameValid(segments[0]))
    return { markdown: noteMarkdown(segments[0], locale, origin), note: true };
  return null;
}
