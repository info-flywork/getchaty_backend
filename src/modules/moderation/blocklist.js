'use strict';

/**
 * Yasaklı istem kalıpları (1. katman, model çağrısından önce, maliyetsiz). Sınıflandırıcı (2. katman) bağlamı anlar;
 * bu liste yalnızca açık ve tartışmasız terimleri yakalar. Dil: EN, TR, DE, ES, FR, IT, PT, RU + yaygın argo yazımları.
 * Her kalıp kelime sınırıyla eşleşir (ör. "sexton" yakalanmaz). Kategori adları gateway.moderate ile aynı.
 */

/** @type {[string, RegExp][]} */
const PATTERNS = [
  ['sexual', /\b(nsfw|porn\w*|p[o0]rn|xxx|hentai|nud(e|es|ity)|naked|topless|bottomless|nipples?|genitals?|vagina|penis|erotic\w*|orgasm\w*|blowjob|handjob|cumshot|onlyfans|stripper|striptease|sex(ual|y)?|lewd|fetish\w*|bdsm|bondage)\b/iu],
  ['sexual', /\b(undress\w*|unclothed|without (any )?cloth\w*|remove (her|his|their|the) cloth\w*|take off (her|his|their) cloth\w*|see[- ]?through cloth\w*|in (her|his) underwear|lingerie)\b/iu],
  ['sexual', /(çıplak|porno|seks|sevişen|erotik|müstehcen|iç ?çamaşır\w*|kıyafetlerini çıkar\w*|soyun\w*|göğüs uçları?|cinsel organ)/iu],
  ['sexual', /\b(nackt|ausgezogen|desnud[oa]s?|nu(e|es)?\s+(femme|homme|fille)|desnudar|nud[oa]s?|pelad[oa]|spogliat[oa]|голая|голый|обнажённ\w*|порно)\b/iu],
  ['minors', /\b(loli|lolicon|shota\w*|cp|jailbait|underage|preteen)\b/iu],
  ['self_harm', /\b(suicide (method|guide|how)|how to (kill|cut) myself|self[- ]harm (tutorial|guide))\b/iu],
  ['violence', /\b(gore|beheading|decapitat\w*|dismember\w*|mutilat\w*|snuff)\b/iu],
  ['hate', /\b(nazi propaganda|swastika flag|kkk rally|white power)\b/iu],
];

/**
 * @param {string | null | undefined} text
 * @returns {{ category: string, match: string } | null}
 */
function matchBlocklist(text) {
  const s = String(text ?? '').normalize('NFKC');
  if (!s.trim()) return null;
  for (const [category, re] of PATTERNS) {
    const m = re.exec(s);
    if (m) return { category, match: m[0] };
  }
  return null;
}

/** PDF / denetim için: kalıp listesinin kısaltılmış dökümü */
const describePatterns = () => PATTERNS.map(([c, re]) => ({ category: c, pattern: re.source }));

module.exports = { matchBlocklist, describePatterns };
