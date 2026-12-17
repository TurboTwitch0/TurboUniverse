export type LinkCheck = {
  kind: 'unavailable' | 'google-access';
  label: string;
  checkedOn: string;
  message: string;
  action: string;
};

// These are dated observations about exact destinations, not permanent access rules.
// Matching the URL keeps an owner's replacement link free of an outdated notice.
const checkedOn = 'November 30, 2026';
const googleAccess: LinkCheck = {
  kind: 'google-access', label: 'Google sign-in may be needed', checkedOn,
  message: `Google requested sign-in during the check on ${checkedOn}. Access depends on the account and the site's sharing settings.`,
  action: 'Open Google page',
};
const checks: Readonly<Record<string, LinkCheck>> = {
  'https://sites.google.com/stu.neisd.net/better-neisd-launchpad/home': {
    kind: 'unavailable', label: 'Page unavailable at last check', checkedOn,
    message: `This address did not open when checked on ${checkedOn}. You can try the original page in case it has returned.`,
    action: 'Check original page',
  },
  'https://sites.google.com/stu.neisd.net/koolkats6/home': googleAccess,
  'https://sites.google.com/view/turbochat/full-page-embed': {
    kind: 'google-access',
    label: 'Google sign-in required',
    checkedOn: 'December 17, 2026',
    message: "On December 17, 2026, this link sent signed-out visitors to Google sign-in. Access depends on the account and the site's sharing settings.",
    action: 'Open Google page',
  },
};

export function getLinkCheck(url: string | undefined): LinkCheck | undefined {
  if (!url) return undefined;
  try { return checks[new URL(url).href.replace(/\/$/, '')]; }
  catch { return undefined; }
}
