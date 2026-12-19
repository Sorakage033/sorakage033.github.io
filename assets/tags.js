// NSFW is controlled by the switch. Other tags keep their original order.
export function artworkTags(value, nsfw) {
  const tags = value.split(/[,，、]/).map(tag => tag.trim())
    .filter(tag => tag && !/^[#＃]?nsfw$/i.test(tag));
  if (nsfw) tags.push("NSFW");
  return [...new Set(tags)];
}
