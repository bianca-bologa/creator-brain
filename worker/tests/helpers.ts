export const USER = '11111111-1111-4111-8111-111111111111';
export const M1 = '44444444-4444-4444-8444-444444444444';
export const M2 = '55555555-5555-4555-8555-555555555555';

export const project = {
  info: { name: 'IG', creatorName: 'Ilinca Pavel', platform: 'instagram', followers: 690, country: 'RO', primaryLanguage: 'ro', accountStatus: 'growing' },
  profile: { enjoy: 'alerg si inot' }, audience: { ideal: 'mame tinere' }, objectives: {}, extra: '',
};
export const story = { story: 'Azi la 6 am fost la bazin desi n-aveam chef.' };
export const media = (ids = [M1, M2]) => ids.map((mediaId, i) => ({ mediaId, storagePath: `${USER}/p/c/${i}.jpg`, mimeType: 'image/jpeg' as const }));
export const generateInput = (ids = [M1, M2]) => ({
  project, strategy: null, format: 'ig-carousel', story, angle: { name: 'Povestea', approach: 'storytelling', objective: 'trust', line: 'Ora 6.' },
  lookName: null, media: media(ids),
});
export const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
