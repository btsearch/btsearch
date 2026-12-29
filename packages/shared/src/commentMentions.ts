const MENTION_PATTERN = /(^|[^\p{L}\p{N}._/@-])@([\p{L}\p{N}._-]+)/gu;
const TRAILING_PUNCTUATION = /[._-]$/;
const USERNAME_MAX_LENGTH = 25;

type WrittenMention = { index: number; names: string[] };

function getPossibleNames(written: string): string[] {
  const names = [written];
  let name = written;
  while (name.length > 1 && TRAILING_PUNCTUATION.test(name)) {
    name = name.slice(0, -1);
    names.push(name);
  }
  return names.filter((possibleName) => possibleName.length <= USERNAME_MAX_LENGTH);
}

export function findMentions(text: string): WrittenMention[] {
  return Array.from(text.matchAll(MENTION_PATTERN), (match) => {
    const [, before = "", written = ""] = match;
    return { index: match.index + before.length, names: getPossibleNames(written) };
  });
}

export function findMentionsOf(usernames: ReadonlySet<string>, text: string): { index: number; name: string }[] {
  return findMentions(text).flatMap(({ index, names }) => {
    const name = names.find((possibleName) => usernames.has(possibleName.toLowerCase()));
    return name === undefined ? [] : [{ index, name }];
  });
}
