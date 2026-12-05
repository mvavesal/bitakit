import semver from 'semver';

/**
 * A version range the way people read versions: `>=0.1.0 <1.0.0` is `0.1.0 – 0.x`, `^1.2.0` is
 * `1.2.0 – 1.x`, `~1.2.3` is `1.2.3 – 1.2.x`, `>=1.0.0` is `1.0.0 and later`, `*` is
 * `any version`. A range of any other shape, or an invalid one, comes back as written.
 */
export function rangeText(range: string): string {
  let sets: readonly (readonly semver.Comparator[])[];
  try {
    sets = new semver.Range(range).set;
  } catch {
    return range;
  }
  const [set, ...others] = sets;
  if (!set || others.length) return range;
  if (set.length === 1 && set[0]!.operator === '')
    return set[0]!.value === '' ? 'any version' : set[0]!.semver.version;
  let from: string | undefined;
  let upTo: string | undefined;
  for (const { operator, semver: version } of set) {
    if (operator === '>=' && from === undefined) from = version.version;
    else if (operator === '<' && upTo === undefined && isRoundBound(version))
      upTo =
        version.minor > 0 ? `${version.major}.${version.minor - 1}.x` : `${version.major - 1}.x`;
    else return range;
  }
  if (from && upTo) return `${from} – ${upTo}`;
  if (from && set.length === 1) return `${from} and later`;
  return range;
}

/** An exclusive upper bound like `1.0.0` or `0.4.0-0`: everything below it is `0.x` or `0.3.x`. */
function isRoundBound(version: semver.SemVer) {
  return (
    version.patch === 0 &&
    (version.minor > 0 || version.major > 0) &&
    (version.prerelease.length === 0 || version.prerelease.join('.') === '0')
  );
}
