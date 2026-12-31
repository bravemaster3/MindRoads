/** What the models were made for comes first. Others work less well. */
export const LANGUAGES =
  "en fr es pt de it nl sv pl tr ar hi bn zh ja ko vi id sw no da fi is et lv lt cs sk hu ro bg el hr sr sl sq uk ru ca eu gl ga cy he fa ur ps ku ta te ml mr gu pa kn si ne th lo km my ms tl jv ka hy az kk uz mn am ti so ha yo ig zu xh af rw mg wo ff ln eo".split(
    " ",
  );
export const languageIn = (locale: string) => {
  const names = new Intl.DisplayNames([locale], { type: "language" });
  return (tag: string) => names.of(tag) ?? tag;
};
