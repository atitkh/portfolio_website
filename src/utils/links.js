// What a link button of an entry says, on the page and in the headset alike.
export const linkName = (url) => {
    if (url.includes('github.com')) return 'GitHub';
    if (url.includes('devpost.com')) return 'Devpost';
    if (url.includes('/pdf?') || url.includes('.pdf')) return 'View PDF';
    if (url.includes('researchgate.net')) return 'ResearchGate';
    if (url.includes('ieee.org')) return 'IEEE';
    if (url.includes('youtube.com') || url.includes('youtu.be')) return 'YouTube';
    if (url.includes('snapchat.com')) return 'Try on Snapchat';
    return 'Website';
};

export const linksOf = (entry) => [
    ...(entry.projectLink || []).map((url) => ({ name: linkName(url), url })),
    ...(entry.more ? [{ name: 'Read More', url: `/more/${entry.id}` }] : []),
];
