import { searchKey } from "./model.ts";

const skillVariants = [
  { name: "バレンタインミッキー", parent: "バレンタインミニー", detail: "mickeyv", parentDetail: "minniev", guide: 4010 },
  { name: "バレンタインドナルド", parent: "バレンタインデイジー", detail: "donaldv", parentDetail: "daisyv", guide: 4012 },
].map(({ name, parent, detail, parentDetail, guide }) => [searchKey(name), {
  reason: `${name}は${parent}のスキルで出現する特殊ツムのため、所持・育成管理の対象外です。`,
  sources: [`https://www.tsumtsum.app/tsum/${detail}/`, `https://www.tsumtsum.app/tsum/${parentDetail}/`,
    `https://xn--bdka7fb.jp/${guide}.html`],
}] as const);
const exclusions = new Map(skillVariants);

export function tsumExclusion(name: string) {
  return exclusions.get(searchKey(name));
}
