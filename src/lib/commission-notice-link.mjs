// Preserve historic notice URLs in signed editions while serving the current document.
export function commissionNoticeLink(url) {
  return url
    .replace(
      /^(https:\/\/www\.commission-des-sondages\.fr)\/notices(?=\/files\/notices\/)/,
      '$1',
    )
    .replace(
      /^(https:\/\/www\.commission-des-sondages\.fr)\/notices\/medias\/fichiers\/add(?=\/[1-9]\d*(?:[?#]|$))/,
      '$1/medias/fichiers/open',
    );
}
